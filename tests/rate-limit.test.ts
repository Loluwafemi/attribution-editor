import { beforeEach, describe, expect, it } from 'vitest';
import { consumeRateLimit, resetRateLimiterForTests, resolveRateLimitRule } from '@/lib/rate-limit';
import { requireRenderAccess } from '@/lib/auth/request';
import { resetMockStore } from '@/lib/providers/mock';

describe('consumeRateLimit (mock/in-memory backend)', () => {
  beforeEach(() => {
    resetRateLimiterForTests();
  });

  it('allows requests under the bucket limit', async () => {
    const rule = resolveRateLimitRule('tickers:write');
    for (let i = 0; i < rule.limit; i += 1) {
      const result = await consumeRateLimit('tickers:write', 'tenant-a');
      expect(result.allowed).toBe(true);
    }
  });

  it('blocks once a bucket limit is exceeded, and reports Retry-After info', async () => {
    const rule = resolveRateLimitRule('render:write');
    for (let i = 0; i < rule.limit; i += 1) {
      const result = await consumeRateLimit('render:write', 'tenant-a');
      expect(result.allowed).toBe(true);
    }
    const blocked = await consumeRateLimit('render:write', 'tenant-a');
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.resetAtMs).toBeGreaterThan(Date.now());
  });

  it('keeps separate windows per identity (tenant) within the same bucket', async () => {
    const rule = resolveRateLimitRule('render:write');
    for (let i = 0; i < rule.limit; i += 1) {
      await consumeRateLimit('render:write', 'tenant-a');
    }
    const blockedA = await consumeRateLimit('render:write', 'tenant-a');
    const allowedB = await consumeRateLimit('render:write', 'tenant-b');
    expect(blockedA.allowed).toBe(false);
    expect(allowedB.allowed).toBe(true);
  });

  it('falls back to the default rule for an unknown bucket', () => {
    const rule = resolveRateLimitRule('some-unlisted-bucket');
    expect(rule).toEqual(resolveRateLimitRule('default'));
  });
});

describe('rate limiting wired into requireScopedAccess', () => {
  beforeEach(() => {
    resetMockStore();
  });

  it('returns 429 once the render:write bucket is exhausted for a tenant', async () => {
    const rule = resolveRateLimitRule('render:write');
    let lastStatus = 200;
    for (let i = 0; i < rule.limit + 1; i += 1) {
      const auth = await requireRenderAccess(new Headers());
      if (!auth.ok) {
        lastStatus = auth.response.status;
        expect(auth.response.headers.get('Retry-After')).toBeTruthy();
      }
    }
    expect(lastStatus).toBe(429);
  });
});
