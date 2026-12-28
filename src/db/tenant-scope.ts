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
