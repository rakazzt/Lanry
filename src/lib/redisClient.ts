import { Redis } from '@upstash/redis';

let redisClient: Redis | null | undefined;

export const getRedisClient = (): Redis | null => {
  if (typeof window !== 'undefined') {
    return null;
  }

  if (redisClient !== undefined) {
    return redisClient;
  }

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (!url || !token) {
    if (process.env.NODE_ENV !== 'production') {
      console.warn('Upstash Redis environment variables are not configured. Falling back to in-memory stores.');
    }
    redisClient = null;
    return redisClient;
  }

  redisClient = new Redis({ url, token });
  return redisClient;
};

export const resetRedisClientForTests = () => {
  redisClient = undefined;
};
