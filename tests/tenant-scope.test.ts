import { describe, expect, it } from 'vitest';
import {
  assertTenantId,
  buildAssetStorageKey,
  buildRenderOutputKey,
  buildRenderPosterKey,
  buildWaveformStorageKey,
  isKeyOwnedByTenant,
} from '@/db/tenant-scope';

describe('tenant_id scoping & storage keys', () => {
  it('builds tenant-prefixed keys for assets, waveforms, renders, and posters', () => {
    expect(buildAssetStorageKey('ten_abc', 'asset_1', 'my clip?.mp4')).toBe(
      'tenants/ten_abc/assets/asset_1/my_clip_.mp4',
    );
    expect(buildWaveformStorageKey('ten_abc', 'asset_1')).toBe(
      'tenants/ten_abc/proxies/asset_1/waveform.json',
    );
    expect(buildRenderOutputKey('ten_abc', 'job_9', 'mp4')).toBe(
      'tenants/ten_abc/renders/job_9/output.mp4',
    );
    expect(buildRenderPosterKey('ten_abc', 'job_9')).toBe(
      'tenants/ten_abc/renders/job_9/poster.jpg',
    );
  });

  it('rejects path traversal and empty tenant IDs', () => {
    expect(() => assertTenantId('')).toThrow();
    expect(() => assertTenantId('../other')).toThrow();
    expect(() => assertTenantId('a/b')).toThrow();
  });

  it('verifies tenant key ownership accurately', () => {
    const key = buildAssetStorageKey('ten_a', 'asset_1', 'video.mp4');
    expect(isKeyOwnedByTenant(key, 'ten_a')).toBe(true);
    expect(isKeyOwnedByTenant(key, 'ten_b')).toBe(false);
    expect(isKeyOwnedByTenant('tenants/ten_a/../ten_b/file.mp4', 'ten_a')).toBe(false);
  });
});
