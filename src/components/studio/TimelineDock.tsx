'use client';

import { useRef, useState } from 'react';
import { AlertTriangle, Magnet, Plus, ZoomIn, ZoomOut } from 'lucide-react';
import type { CompositionManifestV1 } from '@/lib/manifest';
import type { AssetRecord, NewsTickerRecord } from '@/lib/providers/types';
import { detectTickerOverlaps } from '@/lib/tickers';
import {
  clampTrimBounds,
  formatTimecode,
  snapTimeSec,
  type SlotSegment,
} from '@/lib/timeline';
import { useEditorStore } from '@/store/useEditorStore';

interface TimelineDockProps {
  manifest: CompositionManifestV1;
  segments: SlotSegment[];
  totalDurationSec: number;
  snapPoints: number[];
  assets: AssetRecord[];
  tickers: NewsTickerRecord[];
  onOpenNewTicker: () => void;
}

export function TimelineDock({
  manifest,
  segments,
  totalDurationSec,
  snapPoints,
  assets,
  tickers,
  onOpenNewTicker,
}: TimelineDockProps) {
  const playheadSec = useEditorStore((s) => s.playheadSec);
  const setPlayheadSec = useEditorStore((s) => s.setPlayheadSec);
  const snapEnabled = useEditorStore((s) => s.snapEnabled);
  const toggleSnap = useEditorStore((s) => s.toggleSnap);
  const selectedTarget = useEditorStore((s) => s.selectedTarget);
  const selectTarget = useEditorStore((s) => s.selectTarget);
  const updateSlot = useEditorStore((s) => s.updateSlot);
  const addScheduledTicker = useEditorStore((s) => s.addScheduledTicker);

  const [zoom, setZoom] = useState(1);
  const trackRef = useRef<HTMLDivElement>(null);

  const safeTotal = Math.max(10, totalDurationSec);
  const overlaps = detectTickerOverlaps(manifest.tickers, safeTotal);

  const handleScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const rawSec = ratio * safeTotal;
    setPlayheadSec(snapEnabled ? snapTimeSec(rawSec, [...snapPoints, Math.round(rawSec * 2) / 2]) : rawSec);
  };

  const handleTrimDelta = (segment: SlotSegment, edge: 'start' | 'end', deltaSec: number) => {
    const rawStart = edge === 'start' ? segment.trimStartSec + deltaSec : segment.trimStartSec;
    const rawEnd = edge === 'end' ? segment.trimEndSec + deltaSec : segment.trimEndSec;
    const clamped = clampTrimBounds(rawStart, rawEnd, segment.rawDurationSec);
    updateSlot(segment.slotKey, {
      trimStartSec: clamped.trimStartSec,
      trimEndSec: clamped.trimEndSec,
    });
  };

  const handleQuickScheduleTicker = () => {
    const first = tickers[0];
    if (!first) {
      onOpenNewTicker();
      return;
    }
    const id = `sched-${Date.now()}`;
    const startSec = Math.round(playheadSec);
    const endSec = Math.min(Math.max(startSec + 15, startSec + 5), Math.max(safeTotal, startSec + 15));
    addScheduledTicker({
      id,
      tickerId: first.id,
      scope: 'full_video',
      startSec,
      endSec,
      position: first.position,
      opacity: 0.95,
      zIndex: 10 + manifest.tickers.length,
    });
    selectTarget({ type: 'ticker', id });
  };

  const playheadPct = Math.min(100, Math.max(0, (playheadSec / safeTotal) * 100));

  return (
    <section className="hidden h-56 shrink-0 flex-col gap-2 overflow-hidden bg-studio-panel p-3 md:flex">
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-studio-muted">
            Assembly Timeline
          </span>
          <span className="font-mono text-[10px] text-studio-muted">
            {formatTimecode(totalDurationSec, manifest.output.fps)}
          </span>
          {overlaps.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-semantic-warning/40 bg-semantic-warning/10 px-2 py-0.5 text-[10px] font-medium text-semantic-warning">
              <AlertTriangle className="h-3 w-3" />
              {overlaps.length} ticker overlap{overlaps.length === 1 ? '' : 's'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleSnap}
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium transition ${
              snapEnabled
                ? 'border-accent-cyan/50 bg-accent-cyan/15 text-accent-cyan'
                : 'border-studio-border bg-studio-canvas text-studio-muted'
            }`}
          >
            <Magnet className="h-3 w-3" />
            Snap
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => setZoom((z) => Math.max(1, Math.round((z - 0.25) * 100) / 100))}
            className="rounded border border-studio-border bg-studio-canvas p-1 text-studio-muted hover:text-studio-text"
          >
            <ZoomOut className="h-3 w-3" />
          </button>
          <span className="w-9 text-center font-mono text-[10px] text-studio-muted">
            {zoom.toFixed(1)}x
          </span>
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => setZoom((z) => Math.min(3, Math.round((z + 0.25) * 100) / 100))}
            className="rounded border border-studio-border bg-studio-canvas p-1 text-studio-muted hover:text-studio-text"
          >
            <ZoomIn className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Scrollable tracks */}
      <div className="flex-1 overflow-x-auto pb-1">
        <div
          ref={trackRef}
          onClick={handleScrub}
          style={{ width: `${Math.max(100, zoom * 100)}%` }}
          className="relative flex h-full min-w-[680px] cursor-crosshair flex-col gap-2"
        >
          {/* Playhead line */}
          <div
            className="pointer-events-none absolute bottom-0 top-0 z-20 w-[2px] bg-accent-cyan"
            style={{ left: `${playheadPct}%` }}
          >
            <span className="absolute -left-1.5 -top-1 h-3 w-3 rounded-full bg-accent-cyan shadow" />
          </div>

          {/* 5-Slot Assembly Track with Waveforms & Trim In/Out Handles */}
          <div className="relative flex h-[78px] w-full gap-0.5 rounded-md border border-studio-border bg-studio-canvas/70 p-1">
            {segments.map((seg) => {
              const widthPct = (seg.durationSec / safeTotal) * 100;
              const asset = assets.find((a) => a.id === seg.assetId);
              const isSelected =
                selectedTarget.type === 'slot' && selectedTarget.slot === seg.slotKey;

              return (
                <div
                  key={seg.slotKey}
                  style={{ width: `${Math.max(widthPct, 4)}%` }}
                  onClick={(e) => {
                    e.stopPropagation();
                    selectTarget({ type: 'slot', slot: seg.slotKey });
                  }}
                  className={`group relative flex h-full flex-col justify-between overflow-hidden rounded border px-2 py-1.5 text-left transition ${
                    isSelected
                      ? 'border-accent-cyan bg-accent-cyan/15'
                      : 'border-studio-border bg-studio-elevated/80 hover:border-studio-muted'
                  }`}
                >
                  {/* Trim In Handle */}
                  <button
                    type="button"
                    aria-label={`Trim ${seg.slotKey} start`}
                    title="Click to trim in (+0.5s) / Shift+Click (-0.5s)"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleTrimDelta(seg, 'start', e.shiftKey ? -0.5 : 0.5);
                    }}
                    className="absolute inset-y-0 left-0 z-10 w-1.5 cursor-ew-resize bg-accent-cyan/0 transition hover:bg-accent-cyan"
                  />
                  {/* Trim Out Handle */}
                  <button
                    type="button"
                    aria-label={`Trim ${seg.slotKey} end`}
                    title="Click to trim out (-0.5s) / Shift+Click (+0.5s)"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleTrimDelta(seg, 'end', e.shiftKey ? 0.5 : -0.5);
                    }}
                    className="absolute inset-y-0 right-0 z-10 w-1.5 cursor-ew-resize bg-accent-cyan/0 transition hover:bg-accent-cyan"
                  />

                  <div className="flex items-center justify-between gap-1 text-[10px]">
                    <span className="truncate font-semibold capitalize text-studio-text">
                      {seg.slotKey}
                    </span>
                    <span className="shrink-0 font-mono text-[9px] text-studio-muted">
                      {seg.durationSec.toFixed(1)}s
                    </span>
                  </div>

                  {/* Waveform bars */}
                  {asset?.waveformPeaks && (
                    <div className="flex h-6 items-end gap-[1px] opacity-80">
                      {asset.waveformPeaks.slice(0, 28).map((peak, idx) => (
                        <span
                          key={idx}
                          className="flex-1 rounded-t bg-accent-cyan/60"
                          style={{ height: `${Math.max(15, Math.round(peak * 100))}%` }}
                        />
                      ))}
                    </div>
                  )}

                  {seg.transitionOutType !== 'cut' && (
                    <span className="absolute bottom-1 right-2 rounded bg-studio-canvas/90 px-1 font-mono text-[8px] text-accent-cyan">
                      {seg.transitionOutType === 'cross_dissolve' ? 'XD' : 'FTB'}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Ticker Schedule Track */}
          <div className="relative flex h-9 w-full items-center rounded-md border border-dashed border-studio-border bg-studio-canvas/50 px-1">
            {manifest.tickers.map((scheduled) => {
              const preset = tickers.find((t) => t.id === scheduled.tickerId);
              const end = scheduled.endSec ?? safeTotal;
              const leftPct = (scheduled.startSec / safeTotal) * 100;
              const widthPct = Math.max(4, ((end - scheduled.startSec) / safeTotal) * 100);
              const isSelected =
                selectedTarget.type === 'ticker' && selectedTarget.id === scheduled.id;
              const isOverlapping = overlaps.some(
                (o) => o.firstId === scheduled.id || o.secondId === scheduled.id,
              );

              return (
                <button
                  key={scheduled.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    selectTarget({ type: 'ticker', id: scheduled.id });
                  }}
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  className={`absolute flex h-6 items-center justify-between truncate rounded border px-2 text-[10px] font-medium transition ${
                    isOverlapping
                      ? 'border-semantic-warning bg-semantic-warning/20 text-semantic-warning'
                      : isSelected
                        ? 'border-accent-cyan bg-accent-cyan/25 text-accent-cyan'
                        : 'border-accent-cyan/40 bg-studio-elevated text-studio-text'
                  }`}
                >
                  <span className="truncate">{preset?.name ?? scheduled.tickerId}</span>
                  <span className="ml-1 shrink-0 font-mono text-[9px] opacity-80">
                    {scheduled.position}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleQuickScheduleTicker();
              }}
              className="ml-auto z-10 inline-flex items-center gap-1 rounded border border-studio-border bg-studio-panel px-2 py-0.5 text-[10px] font-medium text-accent-cyan hover:border-accent-cyan"
            >
              <Plus className="h-3 w-3" />
              Add Ticker
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
