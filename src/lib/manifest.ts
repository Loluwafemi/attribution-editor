import { z } from 'zod';

export const transitionOutSchema = z.object({
  type: z.enum(['cut', 'cross_dissolve', 'fade_to_black']).default('cut'),
  durationSec: z.number().min(0).max(3).default(0.5),
});

export const slotConfigSchema = z
  .object({
    assetId: z.string().min(1),
    trimStartSec: z.number().min(0).default(0),
    trimEndSec: z.number().min(0).nullable().default(null),
    volume: z.number().min(0).max(2).default(1),
    muted: z.boolean().default(false),
    fadeInSec: z.number().min(0).default(0),
    fadeOutSec: z.number().min(0).default(0),
    transitionOut: transitionOutSchema.optional(),
  })
  .refine(
    (slot) => slot.trimEndSec === null || slot.trimEndSec > slot.trimStartSec,
    {
      message: 'trimEndSec must be greater than trimStartSec',
      path: ['trimEndSec'],
    },
  );

export const pipFlyerSchema = z.object({
  assetId: z.string().min(1),
  startSec: z.number().min(0),
  durationSec: z.number().positive(),
  window: z.object({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    width: z.number().gt(0).max(1),
    height: z.number().gt(0).max(1),
    borderRadiusPx: z.number().min(0).default(0),
  }),
  duckMainAudioDb: z.number().max(0).default(0),
});

export const watermarkSchema = z.object({
  assetId: z.string().min(1),
  position: z.enum(['top-left', 'top-right', 'bottom-left', 'bottom-right', 'center']),
  opacity: z.number().min(0.05).max(1),
  scale: z.number().min(0.05).max(0.5),
  marginPx: z.number().int().min(0).default(24),
  animated: z.boolean().default(false),
});

export const scheduledTickerSchema = z
  .object({
    id: z.string().min(1),
    tickerId: z.string().min(1),
    scope: z.enum(['full_video', 'main_only']).default('full_video'),
    startSec: z.number().min(0),
    endSec: z.number().min(0).nullable().optional(),
    position: z.enum(['top', 'bottom']).default('bottom'),
    opacity: z.number().min(0.1).max(1).default(0.95),
    zIndex: z.number().int().min(1).default(10),
  })
  .refine(
    (ticker) =>
      ticker.endSec === undefined || ticker.endSec === null || ticker.endSec > ticker.startSec,
    {
      message: 'endSec must be greater than startSec',
      path: ['endSec'],
    },
  );

export const compositionManifestV1Schema = z.object({
  version: z.literal('1.0'),
  tenantId: z.string().min(1),
  projectId: z.string().optional(),
  output: z.object({
    resolution: z.enum(['720p', '1080p', '4k']),
    aspectRatio: z.enum(['16:9', '9:16', '1:1']).default('16:9'),
    fitMode: z.enum(['fit', 'fill']).default('fit'),
    fps: z.union([z.literal(24), z.literal(25), z.literal(30), z.literal(60)]),
    format: z.enum(['mp4', 'webm']),
    posterFrameSec: z.number().min(0).default(0),
  }),
  slots: z.object({
    intro: slotConfigSchema.nullable().optional(),
    main: slotConfigSchema,
    cast: slotConfigSchema.nullable().optional(),
    outro: slotConfigSchema.nullable().optional(),
  }),
  pipFlyer: pipFlyerSchema.nullable().optional(),
  watermark: watermarkSchema.nullable().optional(),
  tickers: z.array(scheduledTickerSchema).default([]),
  audioPolicy: z.object({
    sampleRate: z.union([z.literal(44100), z.literal(48000)]),
    normalizeLoudness: z.boolean().default(true),
    targetLufs: z.number().default(-14),
  }),
  attribution: z
    .object({
      creatorName: z.string().optional(),
      copyrightNotice: z.string().optional(),
      sourceUrl: z.string().url().optional(),
      embedMetadata: z.boolean().default(true),
    })
    .optional(),
});

export type SlotConfig = z.infer<typeof slotConfigSchema>;
export type ScheduledTicker = z.infer<typeof scheduledTickerSchema>;
export type CompositionManifestV1 = z.infer<typeof compositionManifestV1Schema>;

export function validateManifest(input: unknown): CompositionManifestV1 {
  return compositionManifestV1Schema.parse(input);
}

export function safeValidateManifest(input: unknown) {
  return compositionManifestV1Schema.safeParse(input);
}
