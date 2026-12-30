'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Cloud,
  Code2,
  Download,
  Film,
  HelpCircle,
  Layers,
  Newspaper,
  PanelLeft,
  PanelRight,
  Pencil,
  Plus,
  Redo2,
  Settings2,
  Trash2,
  Undo2,
  UploadCloud,
  X,
} from 'lucide-react';
import { ConfirmDialog, useToast } from '@/components/ui';
import type { DriveSyncResult } from '@/lib/drive/client';
import type { CompositionManifestV1 } from '@/lib/manifest';
import type {
  AssetRecord,
  BrandKitRecord,
  DataMode,
  NewsTickerRecord,
  SessionUser,
} from '@/lib/providers/types';
import {
  MOBILE_EDITOR_TABS,
  shouldIgnoreShortcutEvent,
  type MobileEditorTab,
} from '@/lib/shortcuts';
import { computeSlotSegments } from '@/lib/timeline';
import { useEditorStore } from '@/store/useEditorStore';
import { AssetUploadModal } from './AssetUploadModal';
import { BrandKitModal } from './BrandKitModal';
import { DriveSyncModal } from './DriveSyncModal';
import { ExportModal } from './ExportModal';
import { JsonInspectorModal } from './JsonInspectorModal';
import { KeyboardShortcutsModal } from './KeyboardShortcutsModal';
import { MissingAssetBanner } from './MissingAssetBanner';
import { PreviewStage } from './PreviewStage';
import { SlotInspector } from './SlotInspector';
import { TickerBuilderModal } from './TickerBuilderModal';
import { TimelineDock } from './TimelineDock';

interface StudioShellProps {
  mode: DataMode;
  session: SessionUser | null;
  projectId: string;
  projectName: string;
  initialManifest: CompositionManifestV1;
}

export function StudioShell({
  mode,
  session,
  projectId,
  projectName,
  initialManifest,
}: StudioShellProps) {
  const { toast } = useToast();

  // Zustand editor state
  const manifest = useEditorStore((s) => s.manifest) ?? initialManifest;
  const hydrateProject = useEditorStore((s) => s.hydrateProject);
  const revision = useEditorStore((s) => s.revision);
  const autosaveStatus = useEditorStore((s) => s.autosaveStatus);
  const setAutosaveStatus = useEditorStore((s) => s.setAutosaveStatus);
  const canUndo = useEditorStore((s) => s.past.length > 0);
  const canRedo = useEditorStore((s) => s.future.length > 0);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const setAspectRatio = useEditorStore((s) => s.setAspectRatio);
  const replaceManifest = useEditorStore((s) => s.replaceManifest);
  const removeScheduledTicker = useEditorStore((s) => s.removeScheduledTicker);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const togglePlaying = useEditorStore((s) => s.togglePlaying);
  const setPlaying = useEditorStore((s) => s.setPlaying);
  const stepPlayhead = useEditorStore((s) => s.stepPlayhead);
  const selectTarget = useEditorStore((s) => s.selectTarget);

  const hydratedRef = useRef(false);
  useEffect(() => {
    if (!hydratedRef.current) {
      hydratedRef.current = true;
      hydrateProject(projectId, initialManifest);
    }
  }, [hydrateProject, projectId, initialManifest]);

  // Tenant resources loaded via /api/*
  const [assets, setAssets] = useState<AssetRecord[]>([]);
  const [brandKit, setBrandKit] = useState<BrandKitRecord | null>(null);
  const [tickers, setTickers] = useState<NewsTickerRecord[]>([]);
  const [driveStatus, setDriveStatus] = useState<DriveSyncResult>({
    connected: false,
    folderId: null,
    lastSyncedAt: null,
    tokenExpired: false,
  });

  // UI state
  const [activeMobileTab, setActiveMobileTab] = useState<MobileEditorTab>('Main');
  const [leftDrawerOpen, setLeftDrawerOpen] = useState(false);
  const [rightDrawerOpen, setRightDrawerOpen] = useState(false);

  // Modals
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [brandKitOpen, setBrandKitOpen] = useState(false);
  const [driveOpen, setDriveOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [tickerModalOpen, setTickerModalOpen] = useState(false);
  const [editingTicker, setEditingTicker] = useState<NewsTickerRecord | null>(null);

  const [pendingDelete, setPendingDelete] = useState<{
    type: 'asset' | 'ticker' | 'scheduled_ticker';
    id: string;
    label: string;
  } | null>(null);

  const assetDurations = useMemo(() => {
    const map: Record<string, number> = {};
    for (const a of assets) {
      if (a.durationSec && a.durationSec > 0) map[a.id] = a.durationSec;
    }
    return map;
  }, [assets]);

  const { segments, totalDurationSec, snapPoints } = useMemo(
    () => computeSlotSegments(manifest, assetDurations),
    [manifest, assetDurations],
  );

  // Load workspace assets, brand kit, tickers, drive status
  const loadWorkspaceData = useCallback(async () => {
    if (!session) return;
    try {
      const [assetsRes, kitsRes, tickersRes, driveRes] = await Promise.all([
        fetch('/api/assets'),
        fetch('/api/brand-kits'),
        fetch('/api/tickers'),
        fetch('/api/drive/status'),
      ]);
      if (assetsRes.ok) {
        const data = (await assetsRes.json()) as { assets: AssetRecord[] };
        setAssets(data.assets);
      }
      if (kitsRes.ok) {
        const data = (await kitsRes.json()) as { brandKits: BrandKitRecord[] };
        setBrandKit(data.brandKits.find((k) => k.isDefault) ?? data.brandKits[0] ?? null);
      }
      if (tickersRes.ok) {
        const data = (await tickersRes.json()) as { tickers: NewsTickerRecord[] };
        setTickers(data.tickers);
      }
      if (driveRes.ok) {
        setDriveStatus((await driveRes.json()) as DriveSyncResult);
      }
    } catch {
      toast.warning('Workspace load warning', 'Some tenant resources could not be refreshed.');
    }
  }, [session, toast]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  // Debounced autosave to PATCH /api/projects/:id/manifest
  useEffect(() => {
    if (!hydratedRef.current || revision === 0 || !session) return;
    const timer = setTimeout(async () => {
      setAutosaveStatus('saving');
      try {
        const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/manifest`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ manifest }),
        });
        if (!res.ok) throw new Error('Autosave failed');
        setAutosaveStatus('saved');
      } catch {
        setAutosaveStatus('error');
        toast.warning('Autosave failed', 'Changes remain in local undo history.');
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [revision, manifest, projectId, session, setAutosaveStatus, toast]);

  // Simulated lightweight playhead ticker when playing
  useEffect(() => {
    if (!isPlaying) return;
    const id = setInterval(() => {
      stepPlayhead(0.1, totalDurationSec);
    }, 100);
    return () => clearInterval(id);
  }, [isPlaying, stepPlayhead, totalDurationSec]);

  // Global keyboard shortcuts (Space, J/K/L, Arrows, Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, ?)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (shouldIgnoreShortcutEvent(event.target)) return;

      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }

      if (event.key === '?' || (event.shiftKey && event.key === '/')) {
        event.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }

      if (event.key === ' ') {
        event.preventDefault();
        togglePlaying();
        return;
      }

      const lower = event.key.toLowerCase();
      if (lower === 'j') {
        stepPlayhead(-1, totalDurationSec);
      } else if (lower === 'k') {
        setPlaying(false);
      } else if (lower === 'l') {
        stepPlayhead(1, totalDurationSec);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        stepPlayhead(-(1 / manifest.output.fps), totalDurationSec);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        stepPlayhead(1 / manifest.output.fps, totalDurationSec);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [undo, redo, togglePlaying, setPlaying, stepPlayhead, totalDurationSec, manifest.output.fps]);

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setPendingDelete(null);

    if (target.type === 'scheduled_ticker') {
      removeScheduledTicker(target.id);
      selectTarget({ type: 'slot', slot: 'main' });
      toast.info('Ticker removed', `Removed "${target.label}" from timeline.`);
      return;
    }

    const endpoint =
      target.type === 'asset'
        ? `/api/assets/${encodeURIComponent(target.id)}`
        : `/api/tickers/${encodeURIComponent(target.id)}`;
    const res = await fetch(endpoint, { method: 'DELETE' });
    if (!res.ok) {
      toast.error('Delete failed', `Could not delete ${target.label}.`);
      return;
    }

    if (target.type === 'asset') {
      setAssets((prev) => prev.filter((a) => a.id !== target.id));
      toast.info('Asset deleted', `${target.label} removed from Brand Vault.`);
    } else {
      setTickers((prev) => prev.filter((t) => t.id !== target.id));
      toast.info('Ticker deleted', `"${target.label}" removed from library.`);
    }
  };

  const leftRailContent = (
    <div className="flex h-full flex-col gap-5 overflow-y-auto p-3.5">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-studio-muted">
            <Layers className="h-3.5 w-3.5 text-accent-cyan" />
            Brand Vault
          </h2>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setBrandKitOpen(true)}
              aria-label="Edit Brand Kit"
              className="rounded border border-studio-border bg-studio-elevated p-1 text-studio-muted hover:border-accent-cyan hover:text-studio-text"
            >
              <Settings2 className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="inline-flex items-center gap-1 rounded border border-accent-cyan/40 bg-accent-cyan/10 px-2 py-1 text-[10px] font-medium text-accent-cyan hover:bg-accent-cyan/20"
            >
              <UploadCloud className="h-3 w-3" />
              Upload
            </button>
          </div>
        </div>

        {brandKit && (
          <div className="rounded-md border border-studio-border bg-studio-canvas/70 px-2.5 py-2 text-[11px]">
            <p className="truncate font-medium text-studio-text">{brandKit.name}</p>
            <p className="text-[10px] text-studio-muted">Default Brand Kit · {mode}</p>
          </div>
        )}

        <ul className="space-y-1.5">
          {assets.map((asset) => (
            <li
              key={asset.id}
              className="flex items-center justify-between gap-2 rounded-md border border-studio-border bg-studio-canvas/50 px-2.5 py-2 text-xs hover:border-studio-muted"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-studio-text">{asset.filename}</p>
                <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-studio-muted">
                  <span className="rounded bg-studio-elevated px-1 py-0.5 font-mono uppercase text-accent-cyan">
                    {asset.kind}
                  </span>
                  {asset.waveformKey && <span>waveform</span>}
                </div>
              </div>
              <button
                type="button"
                aria-label={`Delete ${asset.filename}`}
                onClick={() =>
                  setPendingDelete({ type: 'asset', id: asset.id, label: asset.filename })
                }
                className="rounded p-1 text-studio-muted hover:bg-semantic-danger/10 hover:text-semantic-danger"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-studio-muted">
            <Newspaper className="h-3.5 w-3.5 text-accent-cyan" />
            News Tickers
          </h2>
          <button
            type="button"
            onClick={() => {
              setEditingTicker(null);
              setTickerModalOpen(true);
            }}
            className="inline-flex items-center gap-1 rounded border border-studio-border bg-studio-elevated px-2 py-1 text-[10px] font-medium text-accent-cyan hover:border-accent-cyan"
          >
            <Plus className="h-3 w-3" />
            New
          </button>
        </div>

        <ul className="space-y-1.5">
          {tickers.map((ticker) => (
            <li
              key={ticker.id}
              className="rounded-md border border-studio-border bg-studio-canvas/50 p-2.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-medium text-studio-text">{ticker.name}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Edit ${ticker.name}`}
                    onClick={() => {
                      setEditingTicker(ticker);
                      setTickerModalOpen(true);
                    }}
                    className="rounded p-1 text-studio-muted hover:bg-studio-elevated hover:text-studio-text"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${ticker.name}`}
                    onClick={() =>
                      setPendingDelete({ type: 'ticker', id: ticker.id, label: ticker.name })
                    }
                    className="rounded p-1 text-studio-muted hover:bg-semantic-danger/10 hover:text-semantic-danger"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
              <div
                className="mt-1.5 truncate rounded px-2 py-1 text-[10px]"
                style={{
                  backgroundColor: ticker.bgColor,
                  color: ticker.textColor,
                  borderBottom: `2px solid ${ticker.accentColor}`,
                }}
              >
                {ticker.itemsJson.join(ticker.separator)}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );

  const autosaveBadge =
    autosaveStatus === 'saving'
      ? { label: 'Saving...', dot: 'bg-accent-cyan', text: 'text-accent-cyan' }
      : autosaveStatus === 'unsaved'
        ? { label: 'Unsaved', dot: 'bg-semantic-warning', text: 'text-semantic-warning' }
        : autosaveStatus === 'error'
          ? { label: 'Save error', dot: 'bg-semantic-danger', text: 'text-semantic-danger' }
          : { label: 'Saved', dot: 'bg-semantic-success', text: 'text-semantic-success' };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-studio-canvas text-studio-text">
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-studio-border bg-studio-panel px-3 lg:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setLeftDrawerOpen(true)}
            aria-label="Open Brand Vault drawer"
            className="hidden rounded-md border border-studio-border bg-studio-elevated p-1.5 text-studio-muted hover:text-studio-text md:inline-flex lg:hidden"
          >
            <PanelLeft className="h-4 w-4" />
          </button>

          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-accent-cyan/15 text-accent-cyan">
            <Film className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-tight text-studio-text">
              {projectName}
            </p>
            <div className="flex items-center gap-2 text-[11px]">
              <span className={`inline-flex items-center gap-1 ${autosaveBadge.text}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${autosaveBadge.dot}`} />
                {autosaveBadge.label}
              </span>
              <span className="hidden text-studio-muted sm:inline">·</span>
              <span className="hidden font-mono text-studio-muted sm:inline">
                {session?.tenantId ?? 'guest'}
              </span>
            </div>
          </div>
        </div>

        <div className="hidden items-center gap-2 md:flex">
          <div className="flex items-center rounded-md border border-studio-border bg-studio-canvas p-0.5">
            <button
              type="button"
              disabled={!canUndo}
              onClick={undo}
              aria-label="Undo"
              title="Undo (Ctrl/Cmd+Z)"
              className="rounded p-1.5 text-studio-muted hover:bg-studio-elevated hover:text-studio-text disabled:opacity-35"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={redo}
              aria-label="Redo"
              title="Redo (Ctrl/Cmd+Shift+Z)"
              className="rounded p-1.5 text-studio-muted hover:bg-studio-elevated hover:text-studio-text disabled:opacity-35"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <div
            className="flex items-center rounded-md border border-studio-border bg-studio-canvas p-0.5 font-mono text-[11px]"
            role="group"
            aria-label="Aspect ratio presets"
          >
            {(['16:9', '9:16', '1:1'] as const).map((ratio) => (
              <button
                key={ratio}
                type="button"
                onClick={() => setAspectRatio(ratio)}
                className={`rounded px-2 py-1 transition ${
                  manifest.output.aspectRatio === ratio
                    ? 'bg-accent-cyan font-semibold text-studio-canvas'
                    : 'text-studio-muted hover:text-studio-text'
                }`}
              >
                {ratio}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setDriveOpen(true)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition ${
              driveStatus.tokenExpired
                ? 'border-semantic-warning/50 bg-semantic-warning/10 text-semantic-warning'
                : 'border-studio-border bg-studio-canvas text-studio-text hover:border-accent-cyan'
            }`}
          >
            <Cloud className="h-3.5 w-3.5 text-accent-cyan" />
            {driveStatus.tokenExpired
              ? 'Drive Expired'
              : driveStatus.connected
                ? 'Drive Synced'
                : 'Drive Sync'}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            aria-label="Keyboard Shortcuts"
            title="Keyboard Shortcuts (?)"
            className="rounded-md border border-studio-border bg-studio-elevated p-1.5 text-studio-muted transition hover:border-accent-cyan hover:text-studio-text"
          >
            <HelpCircle className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setInspectorOpen(true)}
            className="hidden items-center gap-1.5 rounded-md border border-studio-border bg-studio-elevated px-2.5 py-1.5 text-xs font-medium text-studio-text transition hover:border-accent-cyan sm:inline-flex"
          >
            <Code2 className="h-3.5 w-3.5 text-accent-cyan" />
            <span className="hidden lg:inline">JSON</span>
          </button>

          <button
            type="button"
            onClick={() => setRightDrawerOpen(true)}
            aria-label="Open Inspector drawer"
            className="hidden rounded-md border border-studio-border bg-studio-elevated p-1.5 text-studio-muted hover:text-studio-text md:inline-flex lg:hidden"
          >
            <PanelRight className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() =>
              toast.info('Export Pipeline', 'FFmpeg render workers connect in Phase 5.')
            }
            className="inline-flex items-center gap-1.5 rounded-md bg-accent-cyan px-3 py-1.5 text-xs font-semibold text-studio-canvas transition hover:bg-accent-cyan-hover"
          >
            <Download className="h-3.5 w-3.5" />
            Export
          </button>
        </div>
      </header>

      <MissingAssetBanner projectId={projectId} assets={assets} />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside className="hidden w-[280px] shrink-0 border-r border-studio-border bg-studio-panel lg:block">
          {leftRailContent}
        </aside>

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <PreviewStage
            manifest={manifest}
            segments={segments}
            totalDurationSec={totalDurationSec}
            assets={assets}
            tickers={tickers}
          />

          <TimelineDock
            manifest={manifest}
            segments={segments}
            totalDurationSec={totalDurationSec}
            snapPoints={snapPoints}
            assets={assets}
            tickers={tickers}
            onOpenNewTicker={() => {
              setEditingTicker(null);
              setTickerModalOpen(true);
            }}
          />

          <section className="flex min-h-0 flex-1 flex-col bg-studio-panel md:hidden">
            <div
              className="flex shrink-0 overflow-x-auto border-b border-studio-border bg-studio-canvas px-2"
              role="tablist"
              aria-label="Mobile slot editor"
            >
              {MOBILE_EDITOR_TABS.map((tab) => {
                const active = activeMobileTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setActiveMobileTab(tab);
                      if (tab === 'Intro') selectTarget({ type: 'slot', slot: 'intro' });
                      else if (tab === 'Main') selectTarget({ type: 'slot', slot: 'main' });
                      else if (tab === 'Credits') selectTarget({ type: 'slot', slot: 'cast' });
                      else if (tab === 'Outro') selectTarget({ type: 'slot', slot: 'outro' });
                      else if (tab === 'Flyer/PiP') selectTarget({ type: 'pip' });
                    }}
                    className={`shrink-0 border-b-2 px-3 py-2.5 text-xs font-medium transition ${
                      active
                        ? 'border-accent-cyan text-accent-cyan'
                        : 'border-transparent text-studio-muted'
                    }`}
                  >
                    {tab}
                  </button>
                );
              })}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <SlotInspector
                manifest={manifest}
                assets={assets}
                tickers={tickers}
                onRequestRemoveTicker={(id, label) =>
                  setPendingDelete({ type: 'scheduled_ticker', id, label })
                }
              />
            </div>
          </section>
        </div>

        <aside className="hidden w-[300px] shrink-0 border-l border-studio-border bg-studio-panel lg:block">
          <SlotInspector
            manifest={manifest}
            assets={assets}
            tickers={tickers}
            onRequestRemoveTicker={(id, label) =>
              setPendingDelete({ type: 'scheduled_ticker', id, label })
            }
          />
        </aside>
      </div>

      {/* Tablet Drawers */}
      {leftDrawerOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setLeftDrawerOpen(false)}
          />
          <aside className="relative z-10 flex w-[280px] flex-col border-r border-studio-border bg-studio-panel shadow-2xl">
            <div className="flex items-center justify-between border-b border-studio-border px-3.5 py-2.5">
              <span className="text-xs font-semibold text-studio-text">Vault & Tickers</span>
              <button
                type="button"
                aria-label="Close drawer"
                onClick={() => setLeftDrawerOpen(false)}
                className="rounded p-1 text-studio-muted hover:text-studio-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1">{leftRailContent}</div>
          </aside>
        </div>
      )}

      {rightDrawerOpen && (
        <div className="fixed inset-0 z-40 flex justify-end lg:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setRightDrawerOpen(false)}
          />
          <aside className="relative z-10 flex w-[300px] flex-col border-l border-studio-border bg-studio-panel shadow-2xl">
            <div className="flex items-center justify-between border-b border-studio-border px-3.5 py-2.5">
              <span className="text-xs font-semibold text-studio-text">Inspector</span>
              <button
                type="button"
                aria-label="Close inspector"
                onClick={() => setRightDrawerOpen(false)}
                className="rounded p-1 text-studio-muted hover:text-studio-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1">
              <SlotInspector
                manifest={manifest}
                assets={assets}
                tickers={tickers}
                onRequestRemoveTicker={(id, label) =>
                  setPendingDelete({ type: 'scheduled_ticker', id, label })
                }
              />
            </div>
          </aside>
        </div>
      )}

      {/* Modals */}
      <KeyboardShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <AssetUploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={(asset) => setAssets((prev) => [...prev, asset])}
      />

      <BrandKitModal
        open={brandKitOpen}
        onClose={() => setBrandKitOpen(false)}
        brandKit={brandKit}
        assets={assets}
        onSaved={(kit) => setBrandKit(kit)}
      />

      <TickerBuilderModal
        open={tickerModalOpen}
        onClose={() => setTickerModalOpen(false)}
        editing={editingTicker}
        onSaved={(ticker, isEdit) =>
          setTickers((prev) =>
            isEdit ? prev.map((t) => (t.id === ticker.id ? ticker : t)) : [...prev, ticker],
          )
        }
      />

      <DriveSyncModal
        open={driveOpen}
        onClose={() => setDriveOpen(false)}
        status={driveStatus}
        onStatusChange={setDriveStatus}
      />

      <JsonInspectorModal
        open={inspectorOpen}
        onClose={() => setInspectorOpen(false)}
        manifest={manifest}
        onApply={replaceManifest}
      />

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        projectId={projectId}
        manifest={manifest}
        totalDurationSec={totalDurationSec}
      />

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        onConfirm={handleConfirmDelete}
        title={
          pendingDelete?.type === 'scheduled_ticker'
            ? 'Remove Ticker from Timeline?'
            : pendingDelete?.type === 'ticker'
              ? 'Delete News Ticker?'
              : 'Delete Asset?'
        }
        description={`Are you sure you want to remove "${pendingDelete?.label ?? ''}"?`}
        confirmLabel={pendingDelete?.type === 'scheduled_ticker' ? 'Remove Ticker' : 'Delete'}
      />
    </div>
  );
}
