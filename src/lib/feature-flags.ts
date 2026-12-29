import type { CompositionManifestV1 } from '@/lib/manifest';
import { detectTickerOverlaps, type TickerScheduleWindow } from '@/lib/tickers';

/**
 * Monetization-gated feature stubs (see PROJECT_LITERATURE.md §2).
 * Each flag is read fresh from `process.env` on every check so ops can
 * toggle behavior without a redeploy (e.g. via a platform env var edit).
 */
export const FEATURE_FLAG_NAMES = [
  'FEATURE_4K_EXPORT',
  'FEATURE_ANIMATED_WATERMARK',
  'FEATURE_MULTI_TICKER_OVERLAP',
] as const;

export type FeatureFlagName = (typeof FEATURE_FLAG_NAMES)[number];

/** Safe defaults applied when the env var is unset (mirrors env.example.md). */
const FEATURE_FLAG_DEFAULTS: Record<FeatureFlagName, boolean> = {
  FEATURE_4K_EXPORT: false,
  FEATURE_ANIMATED_WATERMARK: false,
  FEATURE_MULTI_TICKER_OVERLAP: true,
};

export function isFeatureEnabled(flag: FeatureFlagName): boolean {
  const raw = process.env[flag];
  if (raw === undefined || raw === '') return FEATURE_FLAG_DEFAULTS[flag];
  return raw === 'true';
}

export function listFeatureFlags(): Record<FeatureFlagName, boolean> {
  return FEATURE_FLAG_NAMES.reduce(
    (acc, flag) => {
      acc[flag] = isFeatureEnabled(flag);
      return acc;
    },
    {} as Record<FeatureFlagName, boolean>,
  );
}

export class FeatureGateError extends Error {
  readonly flag: FeatureFlagName;

  constructor(flag: FeatureFlagName, message: string) {
    super(message);
    this.name = 'FeatureGateError';
    this.flag = flag;
  }
}

/**
 * Enforces monetization gates against a manifest before it is persisted or
 * sent to a render job. Called from both the manifest PATCH route and the
 * render enqueue route so the UI and AI-agent API share one gate (CLAUDE.md
 * "Single Source of Truth").
 */
export function assertManifestFeatureGates(manifest: CompositionManifestV1): void {
  if (manifest.watermark?.animated && !isFeatureEnabled('FEATURE_ANIMATED_WATERMARK')) {
    throw new FeatureGateError(
      'FEATURE_ANIMATED_WATERMARK',
      'Animated watermarks are gated behind FEATURE_ANIMATED_WATERMARK.',
    );
  }

  if (!isFeatureEnabled('FEATURE_MULTI_TICKER_OVERLAP') && manifest.tickers.length > 1) {
    const windows: TickerScheduleWindow[] = manifest.tickers.map((ticker) => ({
      id: ticker.id,
      tickerId: ticker.tickerId,
      position: ticker.position,
      startSec: ticker.startSec,
      endSec: ticker.endSec ?? null,
    }));
    const overlaps = detectTickerOverlaps(windows);
    if (overlaps.length > 0) {
      const [first] = overlaps;
      throw new FeatureGateError(
        'FEATURE_MULTI_TICKER_OVERLAP',
        `Overlapping tickers at the same position are gated behind FEATURE_MULTI_TICKER_OVERLAP ` +
          `(conflict between "${first.firstId}" and "${first.secondId}" on ${first.position}).`,
      );
    }
  }
}
