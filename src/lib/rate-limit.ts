import { Ratelimit } from '@upstash/ratelimit';
import { NextResponse } from 'next/server';
import type { NextResponse as NextResponseType } from 'next/server';
import { getRedisClient } from '@/lib/redisClient';

export interface RateLimitDefinition {
  limit: number;
  window: number; // seconds
}

export interface EnforceRateLimitOptions {
  request: Request;
  identifier: string;
  userId?: string | null;
  ipLimit: RateLimitDefinition;
  userLimit?: RateLimitDefinition;
  metadata?: Record<string, unknown>;
}

interface LimiterResult {
  success: boolean;
  remaining: number;
  limit: number;
  reset: number;
}

interface Limiter {
  limit(identifier: string): Promise<LimiterResult>;
}

class InMemorySlidingWindowLimiter implements Limiter {
  private readonly hits = new Map<string, number[]>();

  constructor(private readonly limitValue: number, private readonly windowMs: number) {}

  async limit(identifier: string): Promise<LimiterResult> {
    const now = Date.now();
    const windowStart = now - this.windowMs;

    const entries = this.hits.get(identifier) ?? [];
    const filtered = entries.filter((timestamp) => timestamp > windowStart);
    filtered.push(now);
    this.hits.set(identifier, filtered);

    const success = filtered.length <= this.limitValue;
    const oldest = filtered[0] ?? now;
    const reset = oldest + this.windowMs;

    return {
      success,
      remaining: Math.max(0, this.limitValue - filtered.length),
      limit: this.limitValue,
      reset,
    };
  }

  reset(): void {
    this.hits.clear();
  }
}

const limiterCache = new Map<string, Limiter>();

const getLimiter = (cacheKey: string, definition: RateLimitDefinition): Limiter => {
  const cached = limiterCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const redis = getRedisClient();

  if (redis) {
    const ratelimit = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(definition.limit, `${definition.window} s`),
      analytics: true,
      prefix: `rl:${cacheKey}`,
    });

    const limiter: Limiter = {
      async limit(identifier: string): Promise<LimiterResult> {
        const result = await ratelimit.limit(identifier);
        const reset = typeof result.reset === 'number'
          ? (result.reset > 1e12 ? result.reset : result.reset * 1000)
          : Number(result.reset);

        return {
          success: result.success,
          remaining: result.remaining,
          limit: result.limit,
          reset,
        };
      },
    };

    limiterCache.set(cacheKey, limiter);
    return limiter;
  }

  const inMemoryLimiter = new InMemorySlidingWindowLimiter(definition.limit, definition.window * 1000);
  limiterCache.set(cacheKey, inMemoryLimiter);
  return inMemoryLimiter;
};

const getClientIp = (request: Request): string => {
  const forwarded = request.headers.get('x-forwarded-for')
    ?.split(',')[0]
    ?.trim();
  if (forwarded) return forwarded;

  const realIp = request.headers.get('x-real-ip');
  if (realIp) return realIp;

  // @ts-expect-error NextRequest provides ip property
  const requestIp = (request as { ip?: string }).ip;
  if (requestIp) return requestIp;

  return 'unknown';
};

const buildRateLimitResponse = (
  result: LimiterResult,
  identifier: string,
  scope: 'ip' | 'user',
  subject: string,
  metadata?: Record<string, unknown>,
): NextResponseType => {
  const resetTimestamp = result.reset > 1e12 ? result.reset : result.reset * 1000;
  const retryAfterSeconds = Math.max(1, Math.ceil((resetTimestamp - Date.now()) / 1000));

  if (process.env.NODE_ENV !== 'production') {
    console.warn(
      `[rate-limit] ${identifier} blocked for ${scope}=${subject}. limit=${result.limit}, remaining=${result.remaining}, retryAfter=${retryAfterSeconds}s`,
      metadata ?? {},
    );
  }

  const response = NextResponse.json(
    {
      error: 'Too many requests',
      scope,
      retryAfter: retryAfterSeconds,
      limit: result.limit,
      remaining: Math.max(0, result.remaining),
      reset: Math.ceil(resetTimestamp / 1000),
    },
    { status: 429 },
  );

  response.headers.set('Retry-After', retryAfterSeconds.toString());
  response.headers.set('X-RateLimit-Limit', result.limit.toString());
  response.headers.set('X-RateLimit-Remaining', Math.max(0, result.remaining).toString());
  response.headers.set('X-RateLimit-Reset', Math.ceil(resetTimestamp / 1000).toString());
  response.headers.set('X-RateLimit-Scope', scope);

  return response;
};

export const enforceRateLimit = async (
  options: EnforceRateLimitOptions,
): Promise<NextResponseType | null> => {
  const { request, identifier, ipLimit, userLimit, userId, metadata } = options;
  const clientIp = getClientIp(request);

  const ipLimiter = getLimiter(`${identifier}:ip:${ipLimit.limit}:${ipLimit.window}`, ipLimit);
  const ipResult = await ipLimiter.limit(`${identifier}:ip:${clientIp}`);

  if (!ipResult.success) {
    return buildRateLimitResponse(ipResult, identifier, 'ip', clientIp, metadata);
  }

  if (userId && userLimit) {
    const userLimiter = getLimiter(`${identifier}:user:${userLimit.limit}:${userLimit.window}`, userLimit);
    const userResult = await userLimiter.limit(`${identifier}:user:${userId}`);

    if (!userResult.success) {
      return buildRateLimitResponse(userResult, identifier, 'user', userId, metadata);
    }
  }

  return null;
};

export const resetRateLimitStateForTests = () => {
  for (const limiter of limiterCache.values()) {
    if (limiter instanceof InMemorySlidingWindowLimiter) {
      limiter.reset();
    }
  }
  limiterCache.clear();
};

export const testHelpers = {
  getClientIp,
};
