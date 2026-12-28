import { z } from 'zod';

const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Expected 6-digit hex color (e.g. #06B6D4)');

export const newsTickerCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  items: z.array(z.string().trim().min(1).max(240)).min(1).max(20),
  speedPxPerSec: z.number().int().min(20).max(400).default(90),
  position: z.enum(['top', 'bottom']).default('bottom'),
  heightPx: z.number().int().min(24).max(120).default(44),
  bgColor: hexColorSchema.default('#0B0D10'),
  textColor: hexColorSchema.default('#F3F6FA'),
  accentColor: hexColorSchema.default('#06B6D4'),
  separator: z.string().min(1).max(12).default(' • '),
  loopCount: z.number().int().min(0).max(100).default(0),
});

export const newsTickerUpdateSchema = newsTickerCreateSchema.partial();

export type NewsTickerCreateInput = z.infer<typeof newsTickerCreateSchema>;
export type NewsTickerUpdateInput = z.infer<typeof newsTickerUpdateSchema>;

export interface TickerScheduleWindow {
  id: string;
  tickerId: string;
  position: 'top' | 'bottom';
  startSec: number;
  endSec?: number | null;
}

export interface TickerOverlap {
  position: 'top' | 'bottom';
  firstId: string;
  secondId: string;
  overlapStartSec: number;
  overlapEndSec: number;
}

/** Detects overlapping scheduled tickers sharing the same vertical position (top/bottom). */
export function detectTickerOverlaps(
  windows: readonly TickerScheduleWindow[],
  totalDurationSec = Number.POSITIVE_INFINITY,
): TickerOverlap[] {
  const overlaps: TickerOverlap[] = [];

  for (let i = 0; i < windows.length; i += 1) {
    for (let j = i + 1; j < windows.length; j += 1) {
      const a = windows[i];
      const b = windows[j];
      if (a.position !== b.position) continue;

      const aEnd = a.endSec ?? totalDurationSec;
      const bEnd = b.endSec ?? totalDurationSec;
      const start = Math.max(a.startSec, b.startSec);
      const end = Math.min(aEnd, bEnd);

      if (end > start) {
        overlaps.push({
          position: a.position,
          firstId: a.id,
          secondId: b.id,
          overlapStartSec: start,
          overlapEndSec: end,
        });
      }
    }
  }

  return overlaps;
}
