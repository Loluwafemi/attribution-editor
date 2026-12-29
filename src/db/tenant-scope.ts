import { eq, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';

const SAFE_SEGMENT = /[^a-zA-Z0-9._-]/g;

export function assertTenantId(tenantId: string): string {
  const trimmed = tenantId.trim();
  if (!trimmed || trimmed.includes('/') || trimmed.includes('..')) {
    throw new Error('Invalid tenantId');
  }
  return trimmed;
}

export function sanitizeStorageSegment(segment: string): string {
  const cleaned = segment.trim().replace(SAFE_SEGMENT, '_');
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    throw new Error('Invalid storage key segment');
  }
  return cleaned;
}

/** Ensures every Drizzle query includes a non-empty tenant_id predicate. */
export function withTenant<TColumn extends PgColumn>(
  tenantColumn: TColumn,
  tenantId: string,
): SQL {
  return eq(tenantColumn, assertTenantId(tenantId));
}

export function buildAssetStorageKey(tenantId: string, assetId: string, filename: string): string {
  return `tenants/${assertTenantId(tenantId)}/assets/${sanitizeStorageSegment(assetId)}/${sanitizeStorageSegment(filename)}`;
}

export function buildWaveformStorageKey(tenantId: string, assetId: string): string {
  return `tenants/${assertTenantId(tenantId)}/proxies/${sanitizeStorageSegment(assetId)}/waveform.json`;
}

export function buildRenderOutputKey(
  tenantId: string,
  jobId: string,
  ext: 'mp4' | 'webm',
): string {
  return `tenants/${assertTenantId(tenantId)}/renders/${sanitizeStorageSegment(jobId)}/output.${ext}`;
}

export function buildRenderPosterKey(tenantId: string, jobId: string): string {
  return `tenants/${assertTenantId(tenantId)}/renders/${sanitizeStorageSegment(jobId)}/poster.jpg`;
}

export function isKeyOwnedByTenant(storageKey: string, tenantId: string): boolean {
  const prefix = `tenants/${assertTenantId(tenantId)}/`;
  return storageKey.startsWith(prefix) && !storageKey.includes('..');
}

export class TenantIsolationError extends Error {
  constructor(expectedTenantId: string, foundTenantId: string, label: string) {
    super(
      `Tenant isolation violation in ${label}: expected tenant "${expectedTenantId}" but found ` +
        `a record scoped to "${foundTenantId}". Refusing to return cross-tenant data.`,
    );
    this.name = 'TenantIsolationError';
  }
}

/**
 * Defense-in-depth runtime check: re-verifies that a single record returned
 * from a WHERE-scoped query actually belongs to the requested tenant. Catches
 * a regression (e.g. a future query missing its `withTenant` predicate)
 * before cross-tenant data can leak to a caller.
 */
export function assertOwnedByTenant<T extends { tenantId: string }>(
  record: T | null | undefined,
  tenantId: string,
  label: string,
): T | null {
  if (!record) return null;
  if (record.tenantId !== tenantId) {
    throw new TenantIsolationError(tenantId, record.tenantId, label);
  }
  return record;
}

/** Same as {@link assertOwnedByTenant}, applied to every row of a list result. */
export function assertAllOwnedByTenant<T extends { tenantId: string }>(
  records: readonly T[],
  tenantId: string,
  label: string,
): T[] {
  for (const record of records) {
    if (record.tenantId !== tenantId) {
      throw new TenantIsolationError(tenantId, record.tenantId, label);
    }
  }
  return [...records];
}
