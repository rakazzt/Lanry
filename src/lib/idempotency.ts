import { getRedisClient } from '@/lib/redisClient';

const DEFAULT_TTL_SECONDS = 60 * 60 * 24; // 24 hours
const memoryStore = new Map<string, number>();

const buildKey = (key: string): string => `idem:${key}`;

export const acquireIdempotencyKey = async (
  key: string,
  ttlSeconds: number = DEFAULT_TTL_SECONDS,
): Promise<boolean> => {
  const redis = getRedisClient();
  const namespacedKey = buildKey(key);
  const ttlMs = ttlSeconds * 1000;

  if (redis) {
    try {
      const result = await redis.set(namespacedKey, Date.now().toString(), {
        nx: true,
        ex: ttlSeconds,
      });
      return result === 'OK';
    } catch (error) {
      console.error(`[idempotency] Failed to store key ${key}:`, error);
      // Fail closed if Redis errors to avoid duplicate processing
      return false;
    }
  }

  const now = Date.now();
  const existing = memoryStore.get(namespacedKey);

  if (existing && existing > now) {
    return false;
  }

  memoryStore.set(namespacedKey, now + ttlMs);
  return true;
};

export const releaseIdempotencyKey = async (key: string): Promise<void> => {
  const redis = getRedisClient();
  const namespacedKey = buildKey(key);

  if (redis) {
    try {
      await redis.del(namespacedKey);
      return;
    } catch (error) {
      console.error(`[idempotency] Failed to release key ${key}:`, error);
    }
  }

  memoryStore.delete(namespacedKey);
};

export const resetIdempotencyKeysForTests = () => {
  memoryStore.clear();
};
