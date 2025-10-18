import { beforeEach, describe, expect, it } from 'vitest';
import { acquireIdempotencyKey, releaseIdempotencyKey, resetIdempotencyKeysForTests } from '@/lib/idempotency';
import { resetRedisClientForTests } from '@/lib/redisClient';

describe('idempotency utilities', () => {
  beforeEach(() => {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    resetRedisClientForTests();
    resetIdempotencyKeysForTests();
  });

  it('permits the first acquisition and blocks duplicates', async () => {
    const first = await acquireIdempotencyKey('payment-123', 10);
    expect(first).toBe(true);

    const duplicate = await acquireIdempotencyKey('payment-123', 10);
    expect(duplicate).toBe(false);
  });

  it('allows retries after releasing the key', async () => {
    await acquireIdempotencyKey('payment-456', 10);
    await releaseIdempotencyKey('payment-456');

    const retried = await acquireIdempotencyKey('payment-456', 10);
    expect(retried).toBe(true);
  });
});
