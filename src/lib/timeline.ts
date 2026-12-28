import type { CompositionManifestV1 } from '@/lib/manifest';

export const SLOT_KEYS = ['intro', 'main', 'cast', 'outro'] as const;
export type SlotKey = (typeof SLOT_KEYS)[number];

export interface SlotSegment {
  slotKey: SlotKey;
  assetId: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  trimStartSec: number;
  trimEndSec: number;
  rawDurationSec: number;
  transitionOutType: 'cut' | 'cross_dissolve' | 'fade_to_black';
  transitionOutSec: number;
}

export function clampTrimBounds(
  trimStartSec: number,
  trimEndSec: number | null,
  rawDurationSec: number,
  minDurationSec = 0.25,
): { trimStartSec: number; trimEndSec: number } {
  const safeRaw = Math.max(minDurationSec, rawDurationSec);
  const start = Math.max(0, Math.min(trimStartSec, safeRaw - minDurationSec));
  const desiredEnd = trimEndSec === null ? safeRaw : trimEndSec;
  const end = Math.max(start + minDurationSec, Math.min(desiredEnd, safeRaw));
  return {
    trimStartSec: Math.round(start * 100) / 100,
    trimEndSec: Math.round(end * 100) / 100,
  };
}

/** Magnetically snaps a timestamp to nearby anchors (slot edges, playhead, or grid). */
export function snapTimeSec(
  valueSec: number,
  snapPoints: readonly number[],
  thresholdSec = 0.35,
): number {
  const nonNegative = Math.max(0, valueSec);
  let closest = nonNegative;
  let minDelta = thresholdSec;

  for (const point of snapPoints) {
    const delta = Math.abs(point - nonNegative);
    if (delta <= minDelta) {
      minDelta = delta;
      closest = Math.max(0, point);
    }
  }

  return Math.round(closest * 100) / 100;
}

export function computeSlotSegments(
  manifest: CompositionManifestV1,
  assetDurations: Record<string, number>,
): { segments: SlotSegment[]; totalDurationSec: number; snapPoints: number[] } {
  const segments: SlotSegment[] = [];
  const snapPoints: number[] = [0];
  let cursor = 0;

  for (const slotKey of SLOT_KEYS) {
    const slot = manifest.slots[slotKey];
    if (!slot) continue;

    const rawDurationSec = assetDurations[slot.assetId] ?? (slotKey === 'cast' ? 5 : 30);
    const { trimStartSec, trimEndSec } = clampTrimBounds(
      slot.trimStartSec ?? 0,
      slot.trimEndSec ?? null,
      rawDurationSec,
    );
    const durationSec = Math.max(0.25, Math.round((trimEndSec - trimStartSec) * 100) / 100);
    const startSec = Math.round(cursor * 100) / 100;
    const endSec = Math.round((cursor + durationSec) * 100) / 100;

    segments.push({
      slotKey,
      assetId: slot.assetId,
      startSec,
      endSec,
      durationSec,
      trimStartSec,
      trimEndSec,
      rawDurationSec,
      transitionOutType: slot.transitionOut?.type ?? 'cut',
      transitionOutSec: slot.transitionOut?.durationSec ?? 0,
    });

    snapPoints.push(endSec);
    cursor = endSec;
  }

  return {
    segments,
    totalDurationSec: Math.round(cursor * 100) / 100,
    snapPoints,
  };
}

export function formatTimecode(seconds: number, fps = 30): string {
  const safe = Math.max(0, seconds);
  const wholeSec = Math.floor(safe);
  const hrs = Math.floor(wholeSec / 3600);
  const mins = Math.floor((wholeSec % 3600) / 60);
  const secs = wholeSec % 60;
  const frames = Math.floor((safe - wholeSec) * fps) % fps;
  return [hrs, mins, secs, frames].map((n) => String(n).padStart(2, '0')).join(':');
}

export function clampNormalizedWindow(win: {
  x: number;
  y: number;
  width: number;
  height: number;
  borderRadiusPx?: number;
}) {
  const width = Math.min(1, Math.max(0.1, Math.round(win.width * 1000) / 1000));
  const height = Math.min(1, Math.max(0.1, Math.round(win.height * 1000) / 1000));
  const x = Math.min(1 - width, Math.max(0, Math.round(win.x * 1000) / 1000));
  const y = Math.min(1 - height, Math.max(0, Math.round(win.y * 1000) / 1000));
  return {
    x,
    y,
    width,
    height,
    borderRadiusPx: Math.max(0, Math.round(win.borderRadiusPx ?? 0)),
  };
}
