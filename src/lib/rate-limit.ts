import type { DataMode } from '@/lib/providers/types';
import { getRedisConnectionOptions } from '@/lib/render/queue';

export interface RateLimitRule {
  limit: number;
  windowSec: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
}

/**
 * Per-bucket limits, keyed by the same scope names used throughout the API
 * contract (see api-contract.md) so callers rarely need a custom bucket.
 * Buckets not listed fall back to `default`.
 */
export const RATE_LIMIT_RULES: Record<string, RateLimitRule> = {
  'assets:read': { limit: 300, windowSec: 60 },
  'uploads:presign': { limit: 60, windowSec: 60 },
  'projects:write': { limit: 180, windowSec: 60 },
  'tickers:write': { limit: 120, windowSec: 60 },
  'render:write': { limit: 20, windowSec: 60 },
  'api-keys:write': { limit: 10, windowSec: 60 },
  default: { limit: 240, windowSec: 60 },
};

export function resolveRateLimitRule(bucket: string): RateLimitRule {
  return RATE_LIMIT_RULES[bucket] ?? RATE_LIMIT_RULES.default;
}

function currentDataMode(): DataMode {
  return (process.env.DATA_MODE as DataMode | undefined) ?? 'mock';
}

// ---------------------------------------------------------------------------
// Mock / dev backend: in-memory fixed-window counter (single process only;
// adequate for the Guest demo sandbox and for tests).
// ---------------------------------------------------------------------------

interface WindowState {
  count: number;
  windowStartMs: number;
}

const globalForRateLimit = globalThis as typeof globalThis & {
  __aveRateLimitMemory?: Map<string, WindowState>;
};

function getMemoryStore(): Map<string, WindowState> {
  if (!globalForRateLimit.__aveRateLimitMemory) {
    globalForRateLimit.__aveRateLimitMemory = new Map();
  }
  return globalForRateLimit.__aveRateLimitMemory;
}

export function resetRateLimiterForTests(): void {
  globalForRateLimit.__aveRateLimitMemory = new Map();
}

function consumeInMemory(key: string, rule: RateLimitRule): RateLimitResult {
  const store = getMemoryStore();
  const now = Date.now();
  const windowMs = rule.windowSec * 1_000;
  const existing = store.get(key);

  if (!existing || now - existing.windowStartMs >= windowMs) {
    store.set(key, { count: 1, windowStartMs: now });
    return { allowed: true, limit: rule.limit, remaining: rule.limit - 1, resetAtMs: now + windowMs };
  }

  existing.count += 1;
  const resetAtMs = existing.windowStartMs + windowMs;
  if (existing.count > rule.limit) {
    return { allowed: false, limit: rule.limit, remaining: 0, resetAtMs };
  }
  return {
    allowed: true,
    limit: rule.limit,
    remaining: Math.max(0, rule.limit - existing.count),
    resetAtMs,
  };
}

// ---------------------------------------------------------------------------
// Live backend: Redis fixed-window counter (INCR + PEXPIRE), shared across
// every app instance. Fails OPEN on a Redis error so a transient outage
// degrades to "unlimited" rather than blocking all traffic.
// ---------------------------------------------------------------------------

let redisClientPromise: Promise<import('ioredis').Redis> | null = null;

async function getRedisClient(): Promise<import('ioredis').Redis> {
  if (!redisClientPromise) {
    redisClientPromise = (async () => {
      const { default: IORedis } = await import('ioredis');
      const client = new IORedis({ ...getRedisConnectionOptions(), lazyConnect: true });
      client.on('error', (err: unknown) => {
        console.error('Rate limiter Redis connection error', err);
      });
      return client;
    })();
  }
  return redisClientPromise;
}

async function consumeWithRedis(key: string, rule: RateLimitRule): Promise<RateLimitResult> {
  try {
    const client = await getRedisClient();
    const redisKey = `ratelimit:${key}`;
    const count = await client.incr(redisKey);
    if (count === 1) {
      await client.pexpire(redisKey, rule.windowSec * 1_000);
    }
    const ttlMs = await client.pttl(redisKey);
    const resetAtMs = Date.now() + Math.max(0, ttlMs);
    if (count > rule.limit) {
      return { allowed: false, limit: rule.limit, remaining: 0, resetAtMs };
    }
    return {
      allowed: true,
      limit: rule.limit,
      remaining: Math.max(0, rule.limit - count),
      resetAtMs,
    };
  } catch (error) {
    console.error('Rate limiter Redis error; failing open', error);
    return {
      allowed: true,
      limit: rule.limit,
      remaining: rule.limit,
      resetAtMs: Date.now() + rule.windowSec * 1_000,
    };
  }
}

/**
 * Consumes one unit from the (bucket, identity) rate-limit window. Backend is
 * resolved through the same central `DATA_MODE` switch used by
 * `getDataProviders()` (CLAUDE.md "never scatter if(isMock) checks").
 */
export async function consumeRateLimit(
  bucket: string,
  identity: string,
): Promise<RateLimitResult> {
  const rule = resolveRateLimitRule(bucket);
  const key = `${bucket}:${identity}`;

  switch (currentDataMode()) {
    case 'mock':
      return consumeInMemory(key, rule);
    case 'live':
      return consumeWithRedis(key, rule);
    default:
      return consumeInMemory(key, rule);
  }
}
