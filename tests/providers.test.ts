import { describe, expect, it } from 'vitest';
import { getDataProviders, type DataMode } from '@/lib/providers';
import { GUEST_TENANT_ID } from '@/lib/providers/mock';

describe('DATA_MODE provider factory', () => {
  it('returns mock providers with Guest User (guest-demo) and tenant-scoped fixtures', async () => {
    const providers = getDataProviders('mock');
    expect(providers.mode).toBe('mock');

    const session = await providers.auth.getSession();
    expect(session?.tenantId).toBe(GUEST_TENANT_ID);
    expect(session?.isGuest).toBe(true);

    const assets = await providers.assets.listByTenant(GUEST_TENANT_ID);
    expect(assets.length).toBeGreaterThan(0);
    expect(assets.every((a) => a.storageKey.startsWith(`tenants/${GUEST_TENANT_ID}/`))).toBe(true);

    const otherAssets = await providers.assets.listByTenant('other-tenant');
    expect(otherAssets).toEqual([]);

    const tickers = await providers.tickers.listByTenant(GUEST_TENANT_ID);
    expect(tickers.length).toBeGreaterThan(0);
    expect(tickers[0]?.tenantId).toBe(GUEST_TENANT_ID);

    const project = await providers.projects.getById(GUEST_TENANT_ID, 'project-demo-1');
    expect(project?.activeManifestJson.version).toBe('1.0');
  });

  it('returns live providers when mode is live', () => {
    const providers = getDataProviders('live');
    expect(providers.mode).toBe('live');
  });

  it('throws on unsupported DATA_MODE', () => {
    expect(() => getDataProviders('invalid' as DataMode)).toThrow(/Unsupported DATA_MODE/);
  });
});
