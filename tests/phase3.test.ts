import { beforeEach, describe, expect, it } from 'vitest';
import { brandKitUpsertSchema } from '@/lib/brand-kit';
import { getDataProviders } from '@/lib/providers';
import { GUEST_SESSION_USER, GUEST_TENANT_ID, resetMockStore } from '@/lib/providers/mock';
import { buildWaveformExtractionJob } from '@/lib/storage/s3';
import { detectTickerOverlaps, newsTickerCreateSchema } from '@/lib/tickers';
import {
  ASSET_KINDS,
  generateSyntheticWaveformPeaks,
  validateUploadRequest,
} from '@/lib/uploads';

describe('Phase 3 uploads, waveforms, Brand Kits, tickers & Drive sync', () => {
  beforeEach(() => {
    resetMockStore();
  });

  it('validates upload requests across all 6 asset kinds and enforces MIME/size limits', () => {
    expect(ASSET_KINDS).toEqual(['main', 'intro', 'cast', 'flyer', 'outro', 'watermark']);

    expect(
      validateUploadRequest({
        kind: 'main',
        filename: 'talk.mp4',
        contentType: 'video/mp4',
        sizeBytes: 1024 * 1024,
      }).ok,
    ).toBe(true);

    expect(
      validateUploadRequest({
        kind: 'watermark',
        filename: 'logo.svg',
        contentType: 'image/svg+xml',
        sizeBytes: 2048,
      }).ok,
    ).toBe(true);

    expect(
      validateUploadRequest({
        kind: 'watermark',
        filename: 'clip.mp4',
        contentType: 'video/mp4',
        sizeBytes: 1024,
      }).ok,
    ).toBe(false);

    expect(
      validateUploadRequest({
        kind: 'watermark',
        filename: 'huge.png',
        contentType: 'image/png',
        sizeBytes: 20 * 1024 * 1024,
      }).ok,
    ).toBe(false);
  });

  it('generates deterministic waveform peaks and builds tenant-scoped extraction hook', () => {
    const a = generateSyntheticWaveformPeaks('asset-123');
    const b = generateSyntheticWaveformPeaks('asset-123');
    expect(a).toEqual(b);
    expect(a.length).toBe(64);
    expect(a.every((p) => p >= 0.05 && p <= 1)).toBe(true);

    const job = buildWaveformExtractionJob({
      tenantId: GUEST_TENANT_ID,
      assetId: 'asset-123',
      storageKey: `tenants/${GUEST_TENANT_ID}/assets/asset-123/video.mp4`,
      waveformKey: `tenants/${GUEST_TENANT_ID}/proxies/asset-123/waveform.json`,
    });
    expect(job.type).toBe('probe_and_waveform');
    expect(() =>
      buildWaveformExtractionJob({
        tenantId: GUEST_TENANT_ID,
        assetId: 'asset-123',
        storageKey: 'tenants/other-tenant/assets/asset-123/video.mp4',
        waveformKey: `tenants/${GUEST_TENANT_ID}/proxies/asset-123/waveform.json`,
      }),
    ).toThrow();
  });

  it('detects overlapping tickers sharing the same position only', () => {
    const overlaps = detectTickerOverlaps([
      { id: 'a', tickerId: 't1', position: 'bottom', startSec: 0, endSec: 20 },
      { id: 'b', tickerId: 't2', position: 'bottom', startSec: 15, endSec: 30 },
      { id: 'c', tickerId: 't3', position: 'top', startSec: 5, endSec: 25 },
    ]);
    expect(overlaps).toHaveLength(1);
    expect(overlaps[0]).toMatchObject({
      position: 'bottom',
      firstId: 'a',
      secondId: 'b',
      overlapStartSec: 15,
      overlapEndSec: 20,
    });
  });

  it('runs full mock CRUD cycle for assets, brand kits, tickers, and Drive sync with tenant isolation', async () => {
    const providers = getDataProviders('mock');

    // Asset presign -> complete (waveform) -> delete
    const presigned = await providers.assets.createPresignedUpload(GUEST_TENANT_ID, {
      kind: 'intro',
      filename: 'bumper.mp4',
      contentType: 'video/mp4',
      sizeBytes: 512_000,
    });
    expect(presigned.storageKey.startsWith(`tenants/${GUEST_TENANT_ID}/assets/`)).toBe(true);
    const completed = await providers.assets.completeUpload(GUEST_TENANT_ID, presigned.assetId);
    expect(completed?.waveformQueued).toBe(true);
    expect(completed?.asset.waveformKey).toContain(`/proxies/${presigned.assetId}/waveform.json`);
    expect(await providers.assets.deleteById('other-tenant', presigned.assetId)).toBe(false);
    expect(await providers.assets.deleteById(GUEST_TENANT_ID, presigned.assetId)).toBe(true);

    // Brand kit upsert
    const kitInput = brandKitUpsertSchema.parse({
      name: 'Creator Kit',
      isDefault: true,
      introAssetId: 'asset-intro-1',
    });
    const kit = await providers.brandKits.upsert(GUEST_TENANT_ID, kitInput);
    expect(kit.name).toBe('Creator Kit');
    expect((await providers.brandKits.listByTenant(GUEST_TENANT_ID))[0]?.name).toBe('Creator Kit');

    // Ticker create -> update -> delete
    const tickerInput = newsTickerCreateSchema.parse({
      name: 'Live Breaking',
      items: ['Item A', 'Item B'],
      position: 'top',
    });
    const createdTicker = await providers.tickers.create(GUEST_TENANT_ID, tickerInput);
    const updatedTicker = await providers.tickers.update(GUEST_TENANT_ID, createdTicker.id, {
      speedPxPerSec: 120,
    });
    expect(updatedTicker?.speedPxPerSec).toBe(120);
    expect(await providers.tickers.deleteById(GUEST_TENANT_ID, createdTicker.id)).toBe(true);

    // Drive status -> sync -> disconnect
    const status = await providers.drive.getStatus(GUEST_TENANT_ID, GUEST_SESSION_USER.userId);
    expect(status.connected).toBe(true);
    const synced = await providers.drive.syncWorkspace(GUEST_TENANT_ID, GUEST_SESSION_USER.userId);
    expect(synced.syncedFiles).toContain('tickers.json');
    await providers.drive.disconnect(GUEST_TENANT_ID, GUEST_SESSION_USER.userId);
    const afterDisconnect = await providers.drive.getStatus(
      GUEST_TENANT_ID,
      GUEST_SESSION_USER.userId,
    );
    expect(afterDisconnect.connected).toBe(false);
  });
});
