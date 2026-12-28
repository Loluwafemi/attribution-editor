import { z } from 'zod';

export const brandKitUpsertSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(120),
  isDefault: z.boolean().default(true),
  introAssetId: z.string().min(1).nullable().optional(),
  outroAssetId: z.string().min(1).nullable().optional(),
  watermarkAssetId: z.string().min(1).nullable().optional(),
  watermarkConfigJson: z
    .object({
      position: z
        .enum(['top-left', 'top-right', 'bottom-left', 'bottom-right', 'center'])
        .default('top-right'),
      opacity: z.number().min(0.05).max(1).default(0.85),
      scale: z.number().min(0.05).max(0.5).default(0.14),
      marginPx: z.number().int().min(0).default(24),
    })
    .nullable()
    .optional(),
  attributionJson: z
    .object({
      creatorName: z.string().max(120).optional(),
      copyrightNotice: z.string().max(200).optional(),
      sourceUrl: z.string().url().optional().or(z.literal('')),
      embedMetadata: z.boolean().default(true),
    })
    .nullable()
    .optional(),
});

export type BrandKitUpsertInput = z.infer<typeof brandKitUpsertSchema>;
