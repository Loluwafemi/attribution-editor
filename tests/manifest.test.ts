import { describe, expect, it } from 'vitest';
import { safeValidateManifest, validateManifest } from '@/lib/manifest';

const validManifest = {
  version: '1.0' as const,
  tenantId: 'guest-demo',
  projectId: 'project-1',
  output: {
    resolution: '1080p' as const,
    fps: 30 as const,
    format: 'mp4' as const,
  },
  slots: {
    intro: { assetId: 'asset-intro' },
    main: { assetId: 'asset-main', trimStartSec: 1, trimEndSec: 30 },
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
  tickers: [
    {
      id: 't1',
      tickerId: 'ticker-1',
      startSec: 2,
      endSec: 20,
      position: 'bottom' as const,
    },
  ],
  audioPolicy: {
    sampleRate: 48000 as const,
    normalizeLoudness: true,
  },
};

describe('CompositionManifestV1 validation', () => {
  it('validates a compliant manifest and applies schema defaults', () => {
    const parsed = validateManifest(validManifest);
    expect(parsed.output.aspectRatio).toBe('16:9');
    expect(parsed.output.fitMode).toBe('fit');
    expect(parsed.output.posterFrameSec).toBe(0);
    expect(parsed.audioPolicy.targetLufs).toBe(-14);
    expect(parsed.tickers[0]?.scope).toBe('full_video');
    expect(parsed.slots.main.volume).toBe(1);
    expect(JSON.parse(JSON.stringify(parsed))).toEqual(parsed);
  });

  it('rejects invalid trimEndSec <= trimStartSec', () => {
    const result = safeValidateManifest({
      ...validManifest,
      slots: {
        ...validManifest.slots,
        main: { assetId: 'asset-main', trimStartSec: 10, trimEndSec: 5 },
      },
    });
    expect(result.success).toBe(false);
  });

  it('rejects ticker where endSec <= startSec', () => {
    const result = safeValidateManifest({
      ...validManifest,
      tickers: [
        { id: 't1', tickerId: 'ticker-1', startSec: 15, endSec: 10, position: 'top' },
      ],
    });
    expect(result.success).toBe(false);
  });

  it('rejects missing main slot or unsupported version', () => {
    expect(safeValidateManifest({ ...validManifest, version: '2.0' }).success).toBe(false);
    expect(safeValidateManifest({ ...validManifest, slots: {} }).success).toBe(false);
  });
});
