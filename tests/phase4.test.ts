import { beforeEach, describe, expect, it } from 'vitest';
import type { CompositionManifestV1 } from '@/lib/manifest';
import { getDataProviders } from '@/lib/providers';
import { GUEST_TENANT_ID } from '@/lib/providers/mock';
import {
  clampNormalizedWindow,
  clampTrimBounds,
  computeSlotSegments,
  formatTimecode,
  snapTimeSec,
} from '@/lib/timeline';
import { detectTickerOverlaps } from '@/lib/tickers';
import { MAX_HISTORY, useEditorStore } from '@/store/useEditorStore';

const sampleManifest: CompositionManifestV1 = {
  version: '1.0',
  tenantId: GUEST_TENANT_ID,
  projectId: 'project-demo-1',
  output: {
    resolution: '1080p',
    aspectRatio: '16:9',
    fitMode: 'fit',
    fps: 30,
    format: 'mp4',
    posterFrameSec: 5,
  },
  slots: {
    intro: {
      assetId: 'asset-intro-1',
      trimStartSec: 0,
      trimEndSec: 4,
      volume: 1,
      muted: false,
      fadeInSec: 0,
      fadeOutSec: 0.2,
      transitionOut: { type: 'cross_dissolve', durationSec: 0.5 },
    },
    main: {
      assetId: 'asset-main-1',
      trimStartSec: 0,
      trimEndSec: 60,
      volume: 1,
      muted: false,
      fadeInSec: 0,
      fadeOutSec: 0,
    },
    cast: null,
    outro: {
      assetId: 'asset-outro-1',
      trimStartSec: 0,
      trimEndSec: 5,
      volume: 1,
      muted: false,
      fadeInSec: 0,
      fadeOutSec: 0,
    },
  },
  pipFlyer: {
    assetId: 'asset-flyer-1',
    startSec: 10,
    durationSec: 8,
    window: { x: 0.1, y: 0.1, width: 0.4, height: 0.4, borderRadiusPx: 8 },
    duckMainAudioDb: -6,
  },
  watermark: {
    assetId: 'asset-watermark-1',
    position: 'top-right',
    opacity: 0.85,
    scale: 0.14,
    marginPx: 24,
    animated: false,
  },
  tickers: [],
  audioPolicy: {
    sampleRate: 48000,
    normalizeLoudness: true,
    targetLufs: -14,
  },
};

describe('Phase 4 timeline math, Undo/Redo store & autosave persistence', () => {
  beforeEach(() => {
    useEditorStore.getState().hydrateProject('project-demo-1', sampleManifest);
  });

  it('clamps Trim In/Out bounds safely', () => {
    expect(clampTrimBounds(-2, 100, 30)).toEqual({ trimStartSec: 0, trimEndSec: 30 });
    expect(clampTrimBounds(10, 5, 30)).toEqual({ trimStartSec: 10, trimEndSec: 10.25 });
    expect(clampTrimBounds(5, 18.5, 30)).toEqual({ trimStartSec: 5, trimEndSec: 18.5 });
  });

  it('snaps magnetically to nearby anchor points within threshold', () => {
    expect(snapTimeSec(4.2, [0, 4, 64], 0.35)).toBe(4);
    expect(snapTimeSec(12.8, [0, 4, 64], 0.35)).toBe(12.8);
    expect(snapTimeSec(-1, [0, 4], 0.35)).toBe(0);
  });

  it('computes contiguous slot segments and formats HH:MM:SS:FF timecodes', () => {
    const result = computeSlotSegments(sampleManifest, {
      'asset-intro-1': 4,
      'asset-main-1': 60,
      'asset-outro-1': 5,
    });
    expect(result.segments.map((s) => [s.slotKey, s.startSec, s.endSec])).toEqual([
      ['intro', 0, 4],
      ['main', 4, 64],
      ['outro', 64, 69],
    ]);
    expect(result.totalDurationSec).toBe(69);
    expect(formatTimecode(65.5, 30)).toBe('00:01:05:15');
  });

  it('clamps PiP Flyer normalized window geometry inside [0, 1]', () => {
    expect(clampNormalizedWindow({ x: 0.9, y: -0.2, width: 0.4, height: 0.3 })).toEqual({
      x: 0.6,
      y: 0,
      width: 0.4,
      height: 0.3,
      borderRadiusPx: 0,
    });
  });

  it('supports Undo/Redo history stack, clears redo on new edit, and caps history', () => {
    const store = useEditorStore.getState();
    store.setAspectRatio('9:16');
    store.updateSlot('main', { volume: 0.5, muted: true });

    expect(useEditorStore.getState().manifest?.output.aspectRatio).toBe('9:16');
    expect(useEditorStore.getState().manifest?.slots.main.muted).toBe(true);
    expect(useEditorStore.getState().autosaveStatus).toBe('unsaved');

    useEditorStore.getState().undo();
    expect(useEditorStore.getState().manifest?.slots.main.muted).toBe(false);
    expect(useEditorStore.getState().manifest?.output.aspectRatio).toBe('9:16');

    useEditorStore.getState().redo();
    expect(useEditorStore.getState().manifest?.slots.main.muted).toBe(true);

    useEditorStore.getState().undo();
    useEditorStore.getState().setAspectRatio('1:1');
    expect(useEditorStore.getState().future).toHaveLength(0);

    for (let i = 0; i < MAX_HISTORY + 10; i += 1) {
      useEditorStore.getState().setPosterFrameSec(i);
    }
    expect(useEditorStore.getState().past.length).toBeLessThanOrEqual(MAX_HISTORY);
  });

  it('schedules tickers with overlap detection and saves manifest via tenant-scoped provider', async () => {
    const store = useEditorStore.getState();
    store.addScheduledTicker({
      id: 'st-1',
      tickerId: 'ticker-1',
      scope: 'full_video',
      startSec: 2,
      endSec: 20,
      position: 'bottom',
      opacity: 0.95,
      zIndex: 10,
    });
    store.addScheduledTicker({
      id: 'st-2',
      tickerId: 'ticker-2',
      scope: 'full_video',
      startSec: 15,
      endSec: 30,
      position: 'bottom',
      opacity: 0.95,
      zIndex: 11,
    });
    const current = useEditorStore.getState().manifest!;
    expect(detectTickerOverlaps(current.tickers)).toHaveLength(1);

    const providers = getDataProviders('mock');
    const saved = await providers.projects.saveManifest(GUEST_TENANT_ID, 'project-demo-1', current);
    expect(saved?.activeManifestJson.tickers).toHaveLength(2);
    expect(
      await providers.projects.saveManifest('other-tenant', 'project-demo-1', current),
    ).toBeNull();
  });
});
