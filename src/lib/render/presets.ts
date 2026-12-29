import { isFeatureEnabled } from '@/lib/feature-flags';

export interface ExportPreset {
  id: string;
  label: string;
  description: string;
  resolution: '720p' | '1080p' | '4k';
  aspectRatio: '16:9' | '9:16' | '1:1';
  fps: 24 | 25 | 30 | 60;
  format: 'mp4' | 'webm';
  videoBitrateMbps: number;
  audioBitrateKbps: number;
  featureFlag?: 'FEATURE_4K_EXPORT';
}

export const EXPORT_PRESETS: readonly ExportPreset[] = [
  {
    id: 'draft_720p',
    label: 'Fast Draft · 720p',
    description: 'Quick review export for creator sign-off.',
    resolution: '720p',
    aspectRatio: '16:9',
    fps: 30,
    format: 'mp4',
    videoBitrateMbps: 3.5,
    audioBitrateKbps: 128,
  },
  {
    id: 'standard_1080p',
    label: 'Standard YouTube · 1080p',
    description: 'Balanced H.264/AAC attribution master.',
    resolution: '1080p',
    aspectRatio: '16:9',
    fps: 30,
    format: 'mp4',
    videoBitrateMbps: 8,
    audioBitrateKbps: 192,
  },
  {
    id: 'social_vertical_1080p',
    label: 'Reels / Shorts · 9:16',
    description: 'Vertical 1080×1920 social delivery.',
    resolution: '1080p',
    aspectRatio: '9:16',
    fps: 30,
    format: 'mp4',
    videoBitrateMbps: 8,
    audioBitrateKbps: 192,
  },
  {
    id: 'square_1080p',
    label: 'Square Feed · 1:1',
    description: '1080×1080 square social feed export.',
    resolution: '1080p',
    aspectRatio: '1:1',
    fps: 30,
    format: 'mp4',
    videoBitrateMbps: 6.5,
    audioBitrateKbps: 192,
  },
  {
    id: 'master_4k',
    label: '4K Master · UHD',
    description: 'Pro-tier high-bitrate archive export.',
    resolution: '4k',
    aspectRatio: '16:9',
    fps: 60,
    format: 'mp4',
    videoBitrateMbps: 24,
    audioBitrateKbps: 256,
    featureFlag: 'FEATURE_4K_EXPORT',
  },
] as const;

export function getExportPresetById(id: string): ExportPreset | undefined {
  return EXPORT_PRESETS.find((p) => p.id === id);
}

export function isPresetEnabled(preset: ExportPreset): boolean {
  if (!preset.featureFlag) return true;
  return isFeatureEnabled(preset.featureFlag);
}

export function estimateOutputSizeMb(preset: ExportPreset, durationSec: number): number {
  const safeDuration = Math.max(1, durationSec);
  const totalMbps = preset.videoBitrateMbps + preset.audioBitrateKbps / 1000;
  const mb = (totalMbps * safeDuration) / 8;
  return Math.round(mb * 10) / 10;
}
