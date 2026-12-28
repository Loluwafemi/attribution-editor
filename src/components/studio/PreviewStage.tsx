'use client';

import { useRef, useState } from 'react';
import { Pause, Play, SkipBack, SkipForward, Sparkles } from 'lucide-react';
import type { CompositionManifestV1 } from '@/lib/manifest';
import type { AssetRecord, NewsTickerRecord } from '@/lib/providers/types';
import { formatTimecode, type SlotSegment } from '@/lib/timeline';
import { useEditorStore } from '@/store/useEditorStore';

interface PreviewStageProps {
  manifest: CompositionManifestV1;
  segments: SlotSegment[];
  totalDurationSec: number;
  assets: AssetRecord[];
  tickers: NewsTickerRecord[];
}

export function PreviewStage({
  manifest,
  segments,
  totalDurationSec,
  assets,
  tickers,
}: PreviewStageProps) {
  const playheadSec = useEditorStore((s) => s.playheadSec);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const togglePlaying = useEditorStore((s) => s.togglePlaying);
  const stepPlayhead = useEditorStore((s) => s.stepPlayhead);
  const selectedTarget = useEditorStore((s) => s.selectedTarget);
  const selectTarget = useEditorStore((s) => s.selectTarget);
  const updatePipFlyer = useEditorStore((s) => s.updatePipFlyer);

  const canvasRef = useRef<HTMLDivElement>(null);
  const [draggingPip, setDraggingPip] = useState(false);
  const dragOriginRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null,
  );

  const aspectRatio = manifest.output.aspectRatio;
  const fps = manifest.output.fps;

  const activeSegment =
    segments.find((seg) => playheadSec >= seg.startSec && playheadSec < seg.endSec) ??
    segments[segments.length - 1] ??
    null;
  const activeAsset = activeSegment
    ? assets.find((a) => a.id === activeSegment.assetId) ?? null
    : null;

  const pip = manifest.pipFlyer;
  const pipActive =
    pip != null &&
    playheadSec >= pip.startSec &&
    playheadSec <= pip.startSec + pip.durationSec;

  const watermark = manifest.watermark;
  const watermarkPosClass =
    watermark?.position === 'top-left'
      ? 'left-3 top-3'
      : watermark?.position === 'bottom-left'
        ? 'bottom-3 left-3'
        : watermark?.position === 'bottom-right'
          ? 'bottom-3 right-3'
          : watermark?.position === 'center'
            ? 'left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2'
            : 'right-3 top-3';

  const activeScheduledTickers = manifest.tickers.filter((scheduled) => {
    const end = scheduled.endSec ?? totalDurationSec;
    return playheadSec >= scheduled.startSec && playheadSec <= end;
  });

  const aspectClass =
    aspectRatio === '9:16'
      ? 'aspect-[9/16] h-[250px] md:h-[310px]'
      : aspectRatio === '1:1'
        ? 'aspect-square h-[230px] md:h-[290px]'
        : 'aspect-video w-full max-w-2xl';

  const handlePipPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!pip || !canvasRef.current) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    selectTarget({ type: 'pip' });
    setDraggingPip(true);
    dragOriginRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pip.window.x,
      origY: pip.window.y,
    };
  };

  const handlePipPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!draggingPip || !pip || !canvasRef.current || !dragOriginRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const dx = (e.clientX - dragOriginRef.current.startX) / rect.width;
    const dy = (e.clientY - dragOriginRef.current.startY) / rect.height;
    updatePipFlyer({
      window: {
        ...pip.window,
        x: dragOriginRef.current.origX + dx,
        y: dragOriginRef.current.origY + dy,
      },
    });
  };

  const handlePipPointerUp = () => {
    setDraggingPip(false);
    dragOriginRef.current = null;
  };

  return (
    <section className="flex shrink-0 flex-col items-center justify-center gap-3 border-b border-studio-border bg-studio-canvas px-4 py-3 md:min-h-0 md:flex-1">
      <div
        ref={canvasRef}
        className={`relative flex items-center justify-center overflow-hidden rounded-lg border border-studio-border bg-studio-panel shadow-2xl ${aspectClass}`}
      >
        {/* Safe-zone guide */}
        <div className="pointer-events-none absolute inset-4 rounded border border-dashed border-accent-cyan/35" />

        {/* Active slot readout */}
        <div className="flex flex-col items-center gap-1 px-4 text-center">
          <Sparkles className="h-5 w-5 text-accent-cyan" />
          <p className="text-xs font-semibold capitalize text-studio-text">
            {activeSegment ? `${activeSegment.slotKey} · ${activeAsset?.filename ?? activeSegment.assetId}` : 'Empty Timeline'}
          </p>
          <p className="font-mono text-[11px] text-studio-muted">
            {aspectRatio} · {manifest.output.fitMode.toUpperCase()} · {fps}fps
          </p>
        </div>

        {/* Interactive PiP Flyer Calibrator */}
        {pip && (
          <button
            type="button"
            onPointerDown={handlePipPointerDown}
            onPointerMove={handlePipPointerMove}
            onPointerUp={handlePipPointerUp}
            onClick={(e) => {
              e.stopPropagation();
              selectTarget({ type: 'pip' });
            }}
            style={{
              left: `${pip.window.x * 100}%`,
              top: `${pip.window.y * 100}%`,
              width: `${pip.window.width * 100}%`,
              height: `${pip.window.height * 100}%`,
              borderRadius: `${pip.window.borderRadiusPx ?? 0}px`,
            }}
            title="Drag to calibrate PiP Flyer window"
            className={`absolute flex cursor-move flex-col items-center justify-center border text-[10px] font-mono transition ${
              selectedTarget.type === 'pip'
                ? 'border-accent-cyan bg-accent-cyan/20 text-accent-cyan'
                : pipActive
                  ? 'border-semantic-success/80 bg-semantic-success/15 text-semantic-success'
                  : 'border-dashed border-studio-muted/60 bg-studio-canvas/30 text-studio-muted opacity-60'
            }`}
          >
            <span>PiP Flyer</span>
            <span className="text-[9px]">
              {(pip.window.x * 100).toFixed(0)}%, {(pip.window.y * 100).toFixed(0)}%
            </span>
          </button>
        )}

        {/* Watermark Safe-Zone Preview */}
        {watermark && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              selectTarget({ type: 'watermark' });
            }}
            style={{
              opacity: watermark.opacity,
              width: `${Math.max(10, watermark.scale * 100)}%`,
            }}
            title="Watermark safe-zone anchor"
            className={`absolute ${watermarkPosClass} rounded border px-1.5 py-0.5 text-center font-mono text-[9px] transition ${
              selectedTarget.type === 'watermark'
                ? 'border-accent-cyan bg-accent-cyan/25 text-accent-cyan'
                : 'border-accent-cyan/40 bg-studio-canvas/80 text-studio-text'
            }`}
          >
            WM
          </button>
        )}

        {/* Active Scheduled Ticker Overlays */}
        {activeScheduledTickers.map((scheduled) => {
          const preset = tickers.find((t) => t.id === scheduled.tickerId);
          if (!preset) return null;
          return (
            <button
              key={scheduled.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                selectTarget({ type: 'ticker', id: scheduled.id });
              }}
              style={{
                opacity: scheduled.opacity,
                backgroundColor: preset.bgColor,
                color: preset.textColor,
                zIndex: scheduled.zIndex,
                borderTop:
                  scheduled.position === 'bottom' ? `2px solid ${preset.accentColor}` : undefined,
                borderBottom:
                  scheduled.position === 'top' ? `2px solid ${preset.accentColor}` : undefined,
              }}
              className={`absolute inset-x-0 truncate px-3 py-1 text-left text-[11px] font-medium ${
                scheduled.position === 'top' ? 'top-0' : 'bottom-0'
              } ${selectedTarget.type === 'ticker' && selectedTarget.id === scheduled.id ? 'ring-1 ring-accent-cyan' : ''}`}
            >
              {preset.itemsJson.join(preset.separator)}
            </button>
          );
        })}
      </div>

      {/* Transport Bar */}
      <div className="flex items-center gap-2 rounded-full border border-studio-border bg-studio-panel px-3 py-1.5">
        <button
          type="button"
          onClick={() => stepPlayhead(-1, totalDurationSec)}
          aria-label="Step back (J)"
          title="Step back (J)"
          className="rounded-full p-1 text-studio-muted hover:bg-studio-elevated hover:text-studio-text"
        >
          <SkipBack className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={togglePlaying}
          aria-label={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
          title="Play / Pause (Space)"
          className="rounded-full bg-accent-cyan p-1.5 text-studio-canvas transition hover:bg-accent-cyan-hover"
        >
          {isPlaying ? (
            <Pause className="h-3.5 w-3.5 fill-current" />
          ) : (
            <Play className="h-3.5 w-3.5 fill-current" />
          )}
        </button>
        <button
          type="button"
          onClick={() => stepPlayhead(1, totalDurationSec)}
          aria-label="Step forward (L)"
          title="Step forward (L)"
          className="rounded-full p-1 text-studio-muted hover:bg-studio-elevated hover:text-studio-text"
        >
          <SkipForward className="h-3.5 w-3.5" />
        </button>
        <span className="ml-1 font-mono text-xs text-studio-text">
          {formatTimecode(playheadSec, fps)}{' '}
          <span className="text-studio-muted">/ {formatTimecode(totalDurationSec, fps)}</span>
        </span>
      </div>
    </section>
  );
}
