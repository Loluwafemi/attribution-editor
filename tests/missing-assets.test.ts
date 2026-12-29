import { describe, expect, it } from 'vitest';
import { applyAssetRelink, findManifestAssetRefs, findMissingAssetRefs } from '@/lib/missing-assets';
import { validateManifest } from '@/lib/manifest';

const manifest = validateManifest({
  version: '1.0' as const,
  tenantId: 'guest-demo',
  projectId: 'project-1',
  output: { resolution: '1080p' as const, fps: 30 as const, format: 'mp4' as const },
  slots: {
    intro: { assetId: 'asset-intro' },
    main: { assetId: 'asset-main' },
    cast: null,
    outro: { assetId: 'asset-outro' },
  },
  pipFlyer: {
    assetId: 'asset-flyer',
    startSec: 5,
    durationSec: 8,
    window: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
  },
  watermark: {
    assetId: 'asset-wm',
    position: 'bottom-right' as const,
    opacity: 0.8,
    scale: 0.15,
  },
  tickers: [],
  audioPolicy: { sampleRate: 48000 as const, normalizeLoudness: true },
});

describe('findManifestAssetRefs', () => {
  it('finds every slot/pip/watermark reference, skipping null slots', () => {
    const refs = findManifestAssetRefs(manifest);
    expect(refs).toEqual(
      expect.arrayContaining([
        { path: 'slots.intro', assetId: 'asset-intro', expectedKind: 'intro' },
        { path: 'slots.main', assetId: 'asset-main', expectedKind: 'main' },
        { path: 'slots.outro', assetId: 'asset-outro', expectedKind: 'outro' },
        { path: 'pipFlyer', assetId: 'asset-flyer', expectedKind: 'flyer' },
        { path: 'watermark', assetId: 'asset-wm', expectedKind: 'watermark' },
      ]),
    );
    expect(refs.find((r) => r.path === 'slots.cast')).toBeUndefined();
    expect(refs).toHaveLength(5);
  });
});

describe('findMissingAssetRefs', () => {
  it('flags a reference whose asset was deleted', () => {
    const missing = findMissingAssetRefs(manifest, [
      { id: 'asset-main', kind: 'main', status: 'ready' },
      { id: 'asset-outro', kind: 'outro', status: 'ready' },
      { id: 'asset-flyer', kind: 'flyer', status: 'ready' },
      { id: 'asset-wm', kind: 'watermark', status: 'ready' },
      // asset-intro intentionally absent (deleted)
    ]);
    expect(missing).toEqual([
      { path: 'slots.intro', assetId: 'asset-intro', expectedKind: 'intro', reason: 'deleted' },
    ]);
  });

  it('flags a reference whose asset exists but is not ready', () => {
    const missing = findMissingAssetRefs(manifest, [
      { id: 'asset-intro', kind: 'intro', status: 'ready' },
      { id: 'asset-main', kind: 'main', status: 'pending_upload' },
      { id: 'asset-outro', kind: 'outro', status: 'ready' },
      { id: 'asset-flyer', kind: 'flyer', status: 'ready' },
      { id: 'asset-wm', kind: 'watermark', status: 'ready' },
    ]);
    expect(missing).toEqual([
      { path: 'slots.main', assetId: 'asset-main', expectedKind: 'main', reason: 'not_ready' },
    ]);
  });

  it('reports nothing missing when every reference resolves to a ready asset', () => {
    const missing = findMissingAssetRefs(manifest, [
      { id: 'asset-intro', kind: 'intro', status: 'ready' },
      { id: 'asset-main', kind: 'main', status: 'ready' },
      { id: 'asset-outro', kind: 'outro', status: 'ready' },
      { id: 'asset-flyer', kind: 'flyer', status: 'ready' },
      { id: 'asset-wm', kind: 'watermark', status: 'ready' },
    ]);
    expect(missing).toEqual([]);
  });
});

describe('applyAssetRelink', () => {
  it('swaps a slot asset id without touching trim/volume/etc.', () => {
    const relinked = applyAssetRelink(manifest, 'asset-main', 'asset-main-v2');
    expect(relinked.slots.main.assetId).toBe('asset-main-v2');
    expect(relinked.slots.intro?.assetId).toBe('asset-intro');
  });

  it('swaps the pipFlyer asset id while preserving its window/timing', () => {
    const relinked = applyAssetRelink(manifest, 'asset-flyer', 'asset-flyer-v2');
    expect(relinked.pipFlyer?.assetId).toBe('asset-flyer-v2');
    expect(relinked.pipFlyer?.startSec).toBe(5);
    expect(relinked.pipFlyer?.window).toEqual(manifest.pipFlyer?.window);
  });

  it('swaps the watermark asset id while preserving position/opacity/scale', () => {
    const relinked = applyAssetRelink(manifest, 'asset-wm', 'asset-wm-v2');
    expect(relinked.watermark?.assetId).toBe('asset-wm-v2');
    expect(relinked.watermark?.position).toBe('bottom-right');
  });

  it('is a no-op (deep-copies, no crash) when the fromAssetId is not referenced', () => {
    const relinked = applyAssetRelink(manifest, 'asset-does-not-exist', 'whatever');
    expect(relinked).toEqual(manifest);
    expect(relinked).not.toBe(manifest);
  });
});
