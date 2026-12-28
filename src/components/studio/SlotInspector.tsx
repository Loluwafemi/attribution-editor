'use client';

import { SlidersHorizontal, Trash2, Volume2, VolumeX } from 'lucide-react';
import type { CompositionManifestV1 } from '@/lib/manifest';
import type { AssetRecord, NewsTickerRecord } from '@/lib/providers/types';
import { SLOT_KEYS, type SlotKey } from '@/lib/timeline';
import { useEditorStore } from '@/store/useEditorStore';

interface SlotInspectorProps {
  manifest: CompositionManifestV1;
  assets: AssetRecord[];
  tickers: NewsTickerRecord[];
  onRequestRemoveTicker: (id: string, label: string) => void;
}

export function SlotInspector({
  manifest,
  assets,
  tickers,
  onRequestRemoveTicker,
}: SlotInspectorProps) {
  const selectedTarget = useEditorStore((s) => s.selectedTarget);
  const selectTarget = useEditorStore((s) => s.selectTarget);
  const updateSlot = useEditorStore((s) => s.updateSlot);
  const assignSlotAsset = useEditorStore((s) => s.assignSlotAsset);
  const clearSlot = useEditorStore((s) => s.clearSlot);
  const setPosterFrameSec = useEditorStore((s) => s.setPosterFrameSec);
  const updatePipFlyer = useEditorStore((s) => s.updatePipFlyer);
  const setPipFlyer = useEditorStore((s) => s.setPipFlyer);
  const updateWatermark = useEditorStore((s) => s.updateWatermark);
  const setWatermark = useEditorStore((s) => s.setWatermark);
  const updateScheduledTicker = useEditorStore((s) => s.updateScheduledTicker);

  const flyers = assets.filter((a) => a.kind === 'flyer');
  const watermarks = assets.filter((a) => a.kind === 'watermark');

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-3.5 text-xs">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-studio-muted">
          <SlidersHorizontal className="h-3.5 w-3.5 text-accent-cyan" />
          Inspector
        </h2>
        <span className="font-mono text-[10px] text-accent-cyan">
          {manifest.output.aspectRatio}
        </span>
      </div>

      {/* Quick Target Switcher */}
      <div className="flex flex-wrap gap-1">
        {SLOT_KEYS.map((slot) => (
          <button
            key={slot}
            type="button"
            onClick={() => selectTarget({ type: 'slot', slot })}
            className={`rounded border px-2 py-0.5 text-[10px] capitalize ${
              selectedTarget.type === 'slot' && selectedTarget.slot === slot
                ? 'border-accent-cyan bg-accent-cyan/15 text-accent-cyan'
                : 'border-studio-border bg-studio-canvas text-studio-muted'
            }`}
          >
            {slot}
          </button>
        ))}
        <button
          type="button"
          onClick={() => selectTarget({ type: 'pip' })}
          className={`rounded border px-2 py-0.5 text-[10px] ${
            selectedTarget.type === 'pip'
              ? 'border-accent-cyan bg-accent-cyan/15 text-accent-cyan'
              : 'border-studio-border bg-studio-canvas text-studio-muted'
          }`}
        >
          PiP
        </button>
        <button
          type="button"
          onClick={() => selectTarget({ type: 'watermark' })}
          className={`rounded border px-2 py-0.5 text-[10px] ${
            selectedTarget.type === 'watermark'
              ? 'border-accent-cyan bg-accent-cyan/15 text-accent-cyan'
              : 'border-studio-border bg-studio-canvas text-studio-muted'
          }`}
        >
          WM
        </button>
      </div>

      {/* Slot Controls */}
      {selectedTarget.type === 'slot' && (() => {
        const slotKey: SlotKey = selectedTarget.slot;
        const slot = manifest.slots[slotKey];
        const matchingAssets = assets.filter((a) => a.kind === slotKey);

        return (
          <div className="space-y-3 rounded-lg border border-studio-border bg-studio-canvas/60 p-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold capitalize text-studio-text">{slotKey} Slot</span>
              {slotKey !== 'main' && slot && (
                <button
                  type="button"
                  onClick={() => clearSlot(slotKey)}
                  className="text-[10px] text-semantic-danger hover:underline"
                >
                  Clear
                </button>
              )}
            </div>

            <div>
              <label className="mb-1 block text-[10px] text-studio-muted">Asset</label>
              <select
                value={slot?.assetId ?? ''}
                onChange={(e) => {
                  if (!e.target.value) return;
                  const asset = matchingAssets.find((a) => a.id === e.target.value);
                  assignSlotAsset(slotKey, e.target.value, asset?.durationSec ?? null);
                }}
                className="w-full rounded border border-studio-border bg-studio-panel px-2 py-1.5 text-xs text-studio-text"
              >
                <option value="">Select {slotKey} asset...</option>
                {matchingAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.filename}
                  </option>
                ))}
              </select>
            </div>

            {slot && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1 text-[10px] text-studio-muted">
                    Trim In (s)
                    <input
                      type="number"
                      min={0}
                      step={0.5}
                      value={slot.trimStartSec}
                      onChange={(e) =>
                        updateSlot(slotKey, { trimStartSec: Math.max(0, Number(e.target.value)) })
                      }
                      className="w-full rounded border border-studio-border bg-studio-panel px-2 py-1 font-mono text-xs text-studio-text"
                    />
                  </label>
                  <label className="space-y-1 text-[10px] text-studio-muted">
                    Trim Out (s)
                    <input
                      type="number"
                      min={0}
                      step={0.5}
                      value={slot.trimEndSec ?? ''}
                      placeholder="auto"
                      onChange={(e) =>
                        updateSlot(slotKey, {
                          trimEndSec: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      className="w-full rounded border border-studio-border bg-studio-panel px-2 py-1 font-mono text-xs text-studio-text"
                    />
                  </label>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-[10px] text-studio-muted">
                    <span className="flex items-center gap-1">
                      {slot.muted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
                      Volume ({Math.round(slot.volume * 100)}%)
                    </span>
                    <button
                      type="button"
                      onClick={() => updateSlot(slotKey, { muted: !slot.muted })}
                      className={`rounded px-1.5 py-0.5 text-[10px] ${
                        slot.muted ? 'bg-semantic-danger/20 text-semantic-danger' : 'bg-studio-elevated text-studio-muted'
                      }`}
                    >
                      {slot.muted ? 'Muted' : 'Mute'}
                    </button>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={0.05}
                    value={slot.volume}
                    onChange={(e) => updateSlot(slotKey, { volume: Number(e.target.value) })}
                    className="w-full accent-accent-cyan"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1 text-[10px] text-studio-muted">
                    Fade In (s)
                    <input
                      type="number"
                      min={0}
                      step={0.1}
                      value={slot.fadeInSec}
                      onChange={(e) => updateSlot(slotKey, { fadeInSec: Number(e.target.value) })}
                      className="w-full rounded border border-studio-border bg-studio-panel px-2 py-1 font-mono text-xs text-studio-text"
                    />
                  </label>
                  <label className="space-y-1 text-[10px] text-studio-muted">
                    Fade Out (s)
                    <input
                      type="number"
                      min={0}
                      step={0.1}
                      value={slot.fadeOutSec}
                      onChange={(e) => updateSlot(slotKey, { fadeOutSec: Number(e.target.value) })}
                      className="w-full rounded border border-studio-border bg-studio-panel px-2 py-1 font-mono text-xs text-studio-text"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1 text-[10px] text-studio-muted">
                    Transition Out
                    <select
                      value={slot.transitionOut?.type ?? 'cut'}
                      onChange={(e) =>
                        updateSlot(slotKey, {
                          transitionOut: {
                            type: e.target.value as 'cut' | 'cross_dissolve' | 'fade_to_black',
                            durationSec: slot.transitionOut?.durationSec ?? 0.5,
                          },
                        })
                      }
                      className="w-full rounded border border-studio-border bg-studio-panel px-2 py-1 text-xs text-studio-text"
                    >
                      <option value="cut">Cut</option>
                      <option value="cross_dissolve">Cross Dissolve</option>
                      <option value="fade_to_black">Fade to Black</option>
                    </select>
                  </label>
                  <label className="space-y-1 text-[10px] text-studio-muted">
                    Duration (s)
                    <input
                      type="number"
                      min={0}
                      max={3}
                      step={0.1}
                      value={slot.transitionOut?.durationSec ?? 0}
                      onChange={(e) =>
                        updateSlot(slotKey, {
                          transitionOut: {
                            type: slot.transitionOut?.type ?? 'cut',
                            durationSec: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full rounded border border-studio-border bg-studio-panel px-2 py-1 font-mono text-xs text-studio-text"
                    />
                  </label>
                </div>
              </>
            )}
          </div>
        );
      })()}

      {/* PiP Flyer Calibrator Controls */}
      {selectedTarget.type === 'pip' && (
        <div className="space-y-3 rounded-lg border border-studio-border bg-studio-canvas/60 p-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-studio-text">PiP Flyer Window</span>
            {manifest.pipFlyer ? (
              <button
                type="button"
                onClick={() => setPipFlyer(null)}
                className="text-[10px] text-semantic-danger hover:underline"
              >
                Remove
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  setPipFlyer({
                    assetId: flyers[0]?.id ?? 'asset-flyer-1',
                    startSec: 10,
                    durationSec: 10,
                    window: { x: 0.1, y: 0.12, width: 0.45, height: 0.45, borderRadiusPx: 12 },
                    duckMainAudioDb: -6,
                  })
                }
                className="text-[10px] text-accent-cyan hover:underline"
              >
                Enable PiP
              </button>
            )}
          </div>
          {manifest.pipFlyer && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-[10px] text-studio-muted">
                  Start (s)
                  <input
                    type="number"
                    min={0}
                    value={manifest.pipFlyer.startSec}
                    onChange={(e) => updatePipFlyer({ startSec: Number(e.target.value) })}
                    className="w-full rounded border border-studio-border bg-studio-panel px-2 py-1 font-mono text-xs text-studio-text"
                  />
                </label>
                <label className="space-y-1 text-[10px] text-studio-muted">
                  Duration (s)
                  <input
                    type="number"
                    min={0.5}
                    value={manifest.pipFlyer.durationSec}
                    onChange={(e) => updatePipFlyer({ durationSec: Number(e.target.value) })}
                    className="w-full rounded border border-studio-border bg-studio-panel px-2 py-1 font-mono text-xs text-studio-text"
                  />
                </label>
                <label className="space-y-1 text-[10px] text-studio-muted">
                  Width (0–1)
                  <input
                    type="number"
                    min={0.1}
                    max={1}
                    step={0.02}
                    value={manifest.pipFlyer.window.width}
                    onChange={(e) =>
                      updatePipFlyer({
                        window: { ...manifest.pipFlyer!.window, width: Number(e.target.value) },
                      })
                    }
                    className="w-full rounded border border-studio-border bg-studio-panel px-2 py-1 font-mono text-xs text-studio-text"
                  />
                </label>
                <label className="space-y-1 text-[10px] text-studio-muted">
                  Height (0–1)
                  <input
                    type="number"
                    min={0.1}
                    max={1}
                    step={0.02}
                    value={manifest.pipFlyer.window.height}
                    onChange={(e) =>
                      updatePipFlyer({
                        window: { ...manifest.pipFlyer!.window, height: Number(e.target.value) },
                      })
                    }
                    className="w-full rounded border border-studio-border bg-studio-panel px-2 py-1 font-mono text-xs text-studio-text"
                  />
                </label>
              </div>
              <label className="block space-y-1 text-[10px] text-studio-muted">
                Duck Main Audio (dB): {manifest.pipFlyer.duckMainAudioDb}
                <input
                  type="range"
                  min={-24}
                  max={0}
                  step={1}
                  value={manifest.pipFlyer.duckMainAudioDb}
                  onChange={(e) => updatePipFlyer({ duckMainAudioDb: Number(e.target.value) })}
                  className="w-full accent-accent-cyan"
                />
              </label>
            </>
          )}
        </div>
      )}

      {/* Watermark Controls */}
      {selectedTarget.type === 'watermark' && (
        <div className="space-y-3 rounded-lg border border-studio-border bg-studio-canvas/60 p-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-studio-text">Watermark Safe-Zone</span>
            {manifest.watermark ? (
              <button
                type="button"
                onClick={() => setWatermark(null)}
                className="text-[10px] text-semantic-danger hover:underline"
              >
                Disable
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  setWatermark({
                    assetId: watermarks[0]?.id ?? 'asset-watermark-1',
                    position: 'top-right',
                    opacity: 0.85,
                    scale: 0.14,
                    marginPx: 24,
                    animated: false,
                  })
                }
                className="text-[10px] text-accent-cyan hover:underline"
              >
                Enable
              </button>
            )}
          </div>
          {manifest.watermark && (
            <>
              <select
                value={manifest.watermark.position}
                onChange={(e) =>
                  updateWatermark({
                    position: e.target.value as
                      | 'top-left'
                      | 'top-right'
                      | 'bottom-left'
                      | 'bottom-right'
                      | 'center',
                  })
                }
                className="w-full rounded border border-studio-border bg-studio-panel px-2 py-1.5 text-xs text-studio-text"
              >
                <option value="top-left">Top Left</option>
                <option value="top-right">Top Right</option>
                <option value="bottom-left">Bottom Left</option>
                <option value="bottom-right">Bottom Right</option>
                <option value="center">Center</option>
              </select>
              <label className="block space-y-1 text-[10px] text-studio-muted">
                Opacity: {Math.round(manifest.watermark.opacity * 100)}%
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={manifest.watermark.opacity}
                  onChange={(e) => updateWatermark({ opacity: Number(e.target.value) })}
                  className="w-full accent-accent-cyan"
                />
              </label>
              <label className="block space-y-1 text-[10px] text-studio-muted">
                Scale: {Math.round(manifest.watermark.scale * 100)}%
                <input
                  type="range"
                  min={0.05}
                  max={0.5}
                  step={0.01}
                  value={manifest.watermark.scale}
                  onChange={(e) => updateWatermark({ scale: Number(e.target.value) })}
                  className="w-full accent-accent-cyan"
                />
              </label>
            </>
          )}
        </div>
      )}

      {/* Scheduled Ticker Controls */}
      {selectedTarget.type === 'ticker' && (() => {
        const scheduled = manifest.tickers.find((t) => t.id === selectedTarget.id);
        if (!scheduled) return null;
        const preset = tickers.find((t) => t.id === scheduled.tickerId);

        return (
          <div className="space-y-3 rounded-lg border border-studio-border bg-studio-canvas/60 p-3">
            <div className="flex items-center justify-between">
              <span className="truncate font-semibold text-studio-text">
                {preset?.name ?? 'Scheduled Ticker'}
              </span>
              <button
                type="button"
                aria-label="Remove scheduled ticker"
                onClick={() => onRequestRemoveTicker(scheduled.id, preset?.name ?? 'Ticker')}
                className="rounded p-1 text-semantic-danger hover:bg-semantic-danger/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-[10px] text-studio-muted">
                Start (s)
                <input
                  type="number"
                  min={0}
                  value={scheduled.startSec}
                  onChange={(e) =>
                    updateScheduledTicker(scheduled.id, { startSec: Math.max(0, Number(e.target.value)) })
                  }
                  className="w-full rounded border border-studio-border bg-studio-panel px-2 py-1 font-mono text-xs text-studio-text"
                />
              </label>
              <label className="space-y-1 text-[10px] text-studio-muted">
                End (s)
                <input
                  type="number"
                  min={0}
                  value={scheduled.endSec ?? ''}
                  placeholder="end"
                  onChange={(e) =>
                    updateScheduledTicker(scheduled.id, {
                      endSec: e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                  className="w-full rounded border border-studio-border bg-studio-panel px-2 py-1 font-mono text-xs text-studio-text"
                />
              </label>
            </div>
            <select
              value={scheduled.position}
              onChange={(e) =>
                updateScheduledTicker(scheduled.id, {
                  position: e.target.value as 'top' | 'bottom',
                })
              }
              className="w-full rounded border border-studio-border bg-studio-panel px-2 py-1.5 text-xs text-studio-text"
            >
              <option value="bottom">Bottom</option>
              <option value="top">Top</option>
            </select>
          </div>
        );
      })()}

      {/* Poster Frame Picker */}
      <div className="mt-auto space-y-1.5 rounded-lg border border-studio-border bg-studio-canvas/60 p-3">
        <label className="block text-[10px] font-semibold uppercase tracking-wider text-studio-muted">
          Poster Frame (sec)
        </label>
        <input
          type="number"
          min={0}
          step={0.5}
          value={manifest.output.posterFrameSec}
          onChange={(e) => setPosterFrameSec(Number(e.target.value))}
          className="w-full rounded border border-studio-border bg-studio-panel px-2 py-1 font-mono text-xs text-studio-text"
        />
      </div>
    </div>
  );
}
