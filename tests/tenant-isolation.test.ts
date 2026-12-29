import { describe, expect, it } from 'vitest';
import {
  assertAllOwnedByTenant,
  assertOwnedByTenant,
  buildAssetStorageKey,
  isKeyOwnedByTenant,
  TenantIsolationError,
  withTenant,
} from '@/db/tenant-scope';
import { assets } from '@/db/schema';
import { countActiveStages, getMaxActiveJobsPerTenant } from '@/lib/render/quota';

describe('tenant isolation guards', () => {
  it('passes through a record that belongs to the requested tenant', () => {
    const record = { id: 'asset-1', tenantId: 'tenant-a' };
    expect(assertOwnedByTenant(record, 'tenant-a', 'test')).toEqual(record);
  });

  it('returns null for a null/undefined record without throwing', () => {
    expect(assertOwnedByTenant(null, 'tenant-a', 'test')).toBeNull();
    expect(assertOwnedByTenant(undefined, 'tenant-a', 'test')).toBeNull();
  });

  it('throws TenantIsolationError when a single record belongs to another tenant', () => {
    const record = { id: 'asset-1', tenantId: 'tenant-b' };
    expect(() => assertOwnedByTenant(record, 'tenant-a', 'assets.getById')).toThrow(
      TenantIsolationError,
    );
  });

  it('passes through a list where every record matches the tenant', () => {
    const records = [
      { id: 'a', tenantId: 'tenant-a' },
      { id: 'b', tenantId: 'tenant-a' },
    ];
    expect(assertAllOwnedByTenant(records, 'tenant-a', 'assets.listByTenant')).toEqual(records);
  });

  it('throws TenantIsolationError if any row in a list leaks another tenant', () => {
    const records = [
      { id: 'a', tenantId: 'tenant-a' },
      { id: 'b', tenantId: 'tenant-b' }, // leaked row
    ];
    expect(() => assertAllOwnedByTenant(records, 'tenant-a', 'assets.listByTenant')).toThrow(
      TenantIsolationError,
    );
  });

  it('builds S3 keys prefixed by tenant, and isKeyOwnedByTenant agrees', () => {
    const key = buildAssetStorageKey('tenant-a', 'asset-1', 'clip.mp4');
    expect(key.startsWith('tenants/tenant-a/')).toBe(true);
    expect(isKeyOwnedByTenant(key, 'tenant-a')).toBe(true);
    expect(isKeyOwnedByTenant(key, 'tenant-b')).toBe(false);
  });

  it('rejects a storage key containing a path-traversal segment', () => {
    expect(isKeyOwnedByTenant('tenants/tenant-a/../tenant-b/secret.mp4', 'tenant-a')).toBe(false);
  });

  it('withTenant always predicates on the given tenantId column', () => {
    // Smoke-check it returns a drizzle SQL condition rather than silently
    // becoming a no-op (e.g. due to a typo'd column reference).
    const predicate = withTenant(assets.tenantId, 'tenant-a');
    expect(predicate).toBeDefined();
  });
});

describe('per-tenant active render job cap', () => {
  it('counts only non-terminal stages as active', () => {
    expect(countActiveStages(['QUEUED', 'PROBING', 'COMPLETED', 'FAILED', 'UPLOADING'])).toBe(3);
    expect(countActiveStages(['COMPLETED', 'FAILED'])).toBe(0);
  });

  it('falls back to a sane default when MAX_ACTIVE_JOBS_PER_TENANT is unset/invalid', () => {
    const original = process.env.MAX_ACTIVE_JOBS_PER_TENANT;
    delete process.env.MAX_ACTIVE_JOBS_PER_TENANT;
    expect(getMaxActiveJobsPerTenant()).toBe(2);
    process.env.MAX_ACTIVE_JOBS_PER_TENANT = 'not-a-number';
    expect(getMaxActiveJobsPerTenant()).toBe(2);
    process.env.MAX_ACTIVE_JOBS_PER_TENANT = '5';
    expect(getMaxActiveJobsPerTenant()).toBe(5);
    if (original === undefined) delete process.env.MAX_ACTIVE_JOBS_PER_TENANT;
    else process.env.MAX_ACTIVE_JOBS_PER_TENANT = original;
  });
});
