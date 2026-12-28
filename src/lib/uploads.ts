import { z } from 'zod';

export const ASSET_KINDS = ['main', 'intro', 'cast', 'flyer', 'outro', 'watermark'] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];

export interface UploadPolicy {
  allowedMimeTypes: readonly string[];
  maxSizeBytes: number;
  label: string;
}

const MB = 1024 * 1024;

export const UPLOAD_POLICIES: Record<AssetKind, UploadPolicy> = {
  main: {
    allowedMimeTypes: ['video/mp4', 'video/webm', 'video/quicktime'],
    maxSizeBytes: 2048 * MB,
    label: 'Main Video (MP4, WebM, MOV · max 2 GB)',
  },
  intro: {
    allowedMimeTypes: ['video/mp4', 'video/webm', 'video/quicktime'],
    maxSizeBytes: 250 * MB,
    label: 'Intro Clip (MP4, WebM, MOV · max 250 MB)',
  },
  outro: {
    allowedMimeTypes: ['video/mp4', 'video/webm', 'video/quicktime'],
    maxSizeBytes: 250 * MB,
    label: 'Outro Clip (MP4, WebM, MOV · max 250 MB)',
  },
  cast: {
    allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/webm'],
    maxSizeBytes: 250 * MB,
    label: 'Cast / Credits (PNG, JPG, WebP, MP4, WebM · max 250 MB)',
  },
  flyer: {
    allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/webm'],
    maxSizeBytes: 100 * MB,
    label: 'Ad Flyer / PiP Frame (PNG, JPG, WebP, MP4, WebM · max 100 MB)',
  },
  watermark: {
    allowedMimeTypes: ['image/png', 'image/webp', 'image/svg+xml'],
    maxSizeBytes: 10 * MB,
    label: 'Watermark Bug (PNG, WebP, SVG · max 10 MB)',
  },
};

export const presignUploadSchema = z.object({
  kind: z.enum(ASSET_KINDS),
  filename: z.string().trim().min(1).max(200),
  contentType: z.string().trim().min(1),
  sizeBytes: z.number().int().positive(),
});

export type PresignUploadInput = z.infer<typeof presignUploadSchema>;

export function validateUploadRequest(input: unknown):
  | { ok: true; data: PresignUploadInput }
  | { ok: false; error: string } {
  const parsed = presignUploadSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid upload payload' };
  }

  const policy = UPLOAD_POLICIES[parsed.data.kind];
  if (!policy.allowedMimeTypes.includes(parsed.data.contentType)) {
    return {
      ok: false,
      error: `Unsupported MIME type "${parsed.data.contentType}" for ${parsed.data.kind}. Allowed: ${policy.allowedMimeTypes.join(', ')}`,
    };
  }

  if (parsed.data.sizeBytes > policy.maxSizeBytes) {
    return {
      ok: false,
      error: `File exceeds ${Math.round(policy.maxSizeBytes / MB)} MB limit for ${parsed.data.kind}.`,
    };
  }

  return { ok: true, data: parsed.data };
}

export function isVideoContentType(contentType: string): boolean {
  return contentType.startsWith('video/');
}

/** Deterministic normalized waveform peaks [0..1] keyed by assetId for mock/preview rendering. */
export function generateSyntheticWaveformPeaks(assetId: string, bars = 64): number[] {
  let seed = 2166136261;
  for (let i = 0; i < assetId.length; i += 1) {
    seed ^= assetId.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  const peaks: number[] = [];
  for (let i = 0; i < bars; i += 1) {
    seed = Math.imul(seed ^ (i + 1), 1664525) + 1013904223;
    const normalized = ((seed >>> 0) % 1000) / 1000;
    const shaped = Math.round((0.18 + normalized * 0.78) * 1000) / 1000;
    peaks.push(Math.min(1, Math.max(0.05, shaped)));
  }
  return peaks;
}
