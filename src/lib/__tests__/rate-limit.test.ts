import { beforeEach, describe, expect, it } from 'vitest';
import { enforceRateLimit, resetRateLimitStateForTests } from '@/lib/rate-limit';
import { resetRedisClientForTests } from '@/lib/redisClient';

const buildRequest = (ip: string): Request => new Request('http://localhost/test', {
  headers: {
    'x-forwarded-for': ip,
  },
});

describe('rate limiting utilities', () => {
  beforeEach(() => {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    resetRedisClientForTests();
    resetRateLimitStateForTests();
  });

  it('allows requests within the configured IP budget', async () => {
    const request = buildRequest('203.0.113.10');

    const first = await enforceRateLimit({
      request,
      identifier: 'test-ip-limit',
      ipLimit: { limit: 2, window: 60 },
    });
    expect(first).toBeNull();

    const second = await enforceRateLimit({
      request,
      identifier: 'test-ip-limit',
      ipLimit: { limit: 2, window: 60 },
    });
    expect(second).toBeNull();

    const third = await enforceRateLimit({
      request,
      identifier: 'test-ip-limit',
      ipLimit: { limit: 2, window: 60 },
    });

    expect(third).not.toBeNull();
    expect(third?.status).toBe(429);
    expect(third?.headers.get('Retry-After')).toBeTruthy();
  });

  it('applies user based budgets independently of IP tracking', async () => {
    const request = buildRequest('198.51.100.24');

    const allowed = await enforceRateLimit({
      request,
      identifier: 'user-limit',
      ipLimit: { limit: 5, window: 60 },
      userLimit: { limit: 1, window: 60 },
      userId: 'user-123',
    });
    expect(allowed).toBeNull();

    const blocked = await enforceRateLimit({
      request,
      identifier: 'user-limit',
      ipLimit: { limit: 5, window: 60 },
      userLimit: { limit: 1, window: 60 },
      userId: 'user-123',
    });

    expect(blocked).not.toBeNull();
    expect(blocked?.status).toBe(429);
    expect(blocked?.headers.get('X-RateLimit-Scope')).toBe('user');
  });
});
