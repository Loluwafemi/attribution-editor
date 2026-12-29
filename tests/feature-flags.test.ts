import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  assertManifestFeatureGates,
  FeatureGateError,
  isFeatureEnabled,
  listFeatureFlags,
} from '@/lib/feature-flags';
import { validateManifest, type CompositionManifestV1 } from '@/lib/manifest';
import { getExportPresetById, isPresetEnabled } from '@/lib/render/presets';

const baseManifest = {
  version: '1.0' as const,
  tenantId: 'guest-demo',
  projectId: 'project-1',
  output: { resolution: '1080p' as const, fps: 30 as const, format: 'mp4' as const },
  slots: {
    intro: null,
    main: { assetId: 'asset-main' },
    cast: null,
    outro: null,
  },
  pipFlyer: null,
  watermark: null,
  tickers: [] as CompositionManifestV1['tickers'],
  audioPolicy: { sampleRate: 48000 as const, normalizeLoudness: true },
};

const ENV_KEYS = ['FEATURE_4K_EXPORT', 'FEATURE_ANIMATED_WATERMARK', 'FEATURE_MULTI_TICKER_OVERLAP'] as const;

describe('feature-flags', () => {
  let originalEnv: Record<string, string | undefined>;

  beforeEach(() => {
    originalEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (originalEnv[key] === undefined) delete process.env[key];
      else process.env[key] = originalEnv[key];
    }
  });

  it('applies documented defaults when env vars are unset', () => {
    for (const key of ENV_KEYS) delete process.env[key];
    expect(isFeatureEnabled('FEATURE_4K_EXPORT')).toBe(false);
    expect(isFeatureEnabled('FEATURE_ANIMATED_WATERMARK')).toBe(false);
    expect(isFeatureEnabled('FEATURE_MULTI_TICKER_OVERLAP')).toBe(true);
    expect(listFeatureFlags()).toEqual({
      FEATURE_4K_EXPORT: false,
      FEATURE_ANIMATED_WATERMARK: false,
      FEATURE_MULTI_TICKER_OVERLAP: true,
    });
  });

  it('reads an explicit override', () => {
    process.env.FEATURE_ANIMATED_WATERMARK = 'true';
    expect(isFeatureEnabled('FEATURE_ANIMATED_WATERMARK')).toBe(true);
    process.env.FEATURE_MULTI_TICKER_OVERLAP = 'false';
    expect(isFeatureEnabled('FEATURE_MULTI_TICKER_OVERLAP')).toBe(false);
  });

  it('blocks an animated watermark when the flag is off', () => {
    delete process.env.FEATURE_ANIMATED_WATERMARK;
    const manifest = validateManifest({
      ...baseManifest,
      watermark: {
        assetId: 'asset-wm',
        position: 'bottom-right' as const,
        opacity: 0.8,
        scale: 0.15,
        animated: true,
      },
    });
    expect(() => assertManifestFeatureGates(manifest)).toThrow(FeatureGateError);
  });

  it('allows an animated watermark once the flag is on', () => {
    process.env.FEATURE_ANIMATED_WATERMARK = 'true';
    const manifest = validateManifest({
      ...baseManifest,
      watermark: {
        assetId: 'asset-wm',
        position: 'bottom-right' as const,
        opacity: 0.8,
        scale: 0.15,
        animated: true,
      },
    });
    expect(() => assertManifestFeatureGates(manifest)).not.toThrow();
  });

  it('allows a non-animated watermark regardless of the flag', () => {
    delete process.env.FEATURE_ANIMATED_WATERMARK;
    const manifest = validateManifest({
      ...baseManifest,
      watermark: {
        assetId: 'asset-wm',
        position: 'bottom-right' as const,
        opacity: 0.8,
        scale: 0.15,
      },
    });
    expect(() => assertManifestFeatureGates(manifest)).not.toThrow();
  });

  it('blocks overlapping same-position tickers when the overlap flag is off', () => {
    process.env.FEATURE_MULTI_TICKER_OVERLAP = 'false';
    const manifest = validateManifest({
      ...baseManifest,
      tickers: [
        { id: 't1', tickerId: 'ticker-1', startSec: 0, endSec: 20, position: 'bottom' as const },
        { id: 't2', tickerId: 'ticker-2', startSec: 10, endSec: 30, position: 'bottom' as const },
      ],
    });
    expect(() => assertManifestFeatureGates(manifest)).toThrow(FeatureGateError);
  });

  it('allows overlapping tickers on different positions even when the flag is off', () => {
    process.env.FEATURE_MULTI_TICKER_OVERLAP = 'false';
    const manifest = validateManifest({
      ...baseManifest,
      tickers: [
        { id: 't1', tickerId: 'ticker-1', startSec: 0, endSec: 20, position: 'bottom' as const },
        { id: 't2', tickerId: 'ticker-2', startSec: 10, endSec: 30, position: 'top' as const },
      ],
    });
    expect(() => assertManifestFeatureGates(manifest)).not.toThrow();
  });

  it('allows overlapping same-position tickers once the flag is on (default)', () => {
    delete process.env.FEATURE_MULTI_TICKER_OVERLAP;
    const manifest = validateManifest({
      ...baseManifest,
      tickers: [
        { id: 't1', tickerId: 'ticker-1', startSec: 0, endSec: 20, position: 'bottom' as const },
        { id: 't2', tickerId: 'ticker-2', startSec: 10, endSec: 30, position: 'bottom' as const },
      ],
    });
    expect(() => assertManifestFeatureGates(manifest)).not.toThrow();
  });

  it('delegates export-preset gating to the central registry', () => {
    delete process.env.FEATURE_4K_EXPORT;
    const preset4k = getExportPresetById('master_4k');
    expect(preset4k).toBeDefined();
    if (!preset4k) return;
    expect(isPresetEnabled(preset4k)).toBe(false);
    process.env.FEATURE_4K_EXPORT = 'true';
    expect(isPresetEnabled(preset4k)).toBe(true);
  });
});
