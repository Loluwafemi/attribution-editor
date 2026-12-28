import { create } from 'zustand';
import type {
  CompositionManifestV1,
  ScheduledTicker,
  SlotConfig,
} from '@/lib/manifest';
import { clampNormalizedWindow, type SlotKey } from '@/lib/timeline';

export const MAX_HISTORY = 50;

export type SelectedTarget =
  | { type: 'slot'; slot: SlotKey }
  | { type: 'pip' }
  | { type: 'watermark' }
  | { type: 'ticker'; id: string };

export type AutosaveStatus = 'saved' | 'saving' | 'unsaved' | 'error';

export interface EditorState {
  projectId: string;
  manifest: CompositionManifestV1 | null;
  past: CompositionManifestV1[];
  future: CompositionManifestV1[];
  selectedTarget: SelectedTarget;
  playheadSec: number;
  isPlaying: boolean;
  snapEnabled: boolean;
  autosaveStatus: AutosaveStatus;
  revision: number;

  // Actions
  hydrateProject: (projectId: string, manifest: CompositionManifestV1) => void;
  selectTarget: (target: SelectedTarget) => void;
  setPlayheadSec: (sec: number) => void;
  stepPlayhead: (deltaSec: number, maxDurationSec?: number) => void;
  setPlaying: (playing: boolean) => void;
  togglePlaying: () => void;
  toggleSnap: () => void;
  setAutosaveStatus: (status: AutosaveStatus) => void;

  // Undo/Redo
  undo: () => void;
  redo: () => void;

  // Manifest mutations (all recorded in history)
  replaceManifest: (manifest: CompositionManifestV1) => void;
  setAspectRatio: (aspectRatio: '16:9' | '9:16' | '1:1') => void;
  setFitMode: (fitMode: 'fit' | 'fill') => void;
  setPosterFrameSec: (sec: number) => void;
  assignSlotAsset: (slotKey: SlotKey, assetId: string, durationSec?: number | null) => void;
  clearSlot: (slotKey: Exclude<SlotKey, 'main'>) => void;
  updateSlot: (slotKey: SlotKey, patch: Partial<SlotConfig>) => void;
  setPipFlyer: (pipFlyer: CompositionManifestV1['pipFlyer']) => void;
  updatePipFlyer: (
    patch: Partial<NonNullable<CompositionManifestV1['pipFlyer']>>,
  ) => void;
  setWatermark: (watermark: CompositionManifestV1['watermark']) => void;
  updateWatermark: (
    patch: Partial<NonNullable<CompositionManifestV1['watermark']>>,
  ) => void;
  addScheduledTicker: (ticker: ScheduledTicker) => void;
  updateScheduledTicker: (id: string, patch: Partial<ScheduledTicker>) => void;
  removeScheduledTicker: (id: string) => void;
}

function cloneManifest(m: CompositionManifestV1): CompositionManifestV1 {
  return JSON.parse(JSON.stringify(m)) as CompositionManifestV1;
}

function commitMutation(
  state: EditorState,
  updater: (draft: CompositionManifestV1) => CompositionManifestV1,
): Partial<EditorState> {
  if (!state.manifest) return {};
  const next = updater(cloneManifest(state.manifest));
  const past = [...state.past, cloneManifest(state.manifest)].slice(-MAX_HISTORY);
  return {
    manifest: next,
    past,
    future: [],
    autosaveStatus: 'unsaved',
    revision: state.revision + 1,
  };
}

export const useEditorStore = create<EditorState>((set) => ({
  projectId: 'project-demo-1',
  manifest: null,
  past: [],
  future: [],
  selectedTarget: { type: 'slot', slot: 'main' },
  playheadSec: 0,
  isPlaying: false,
  snapEnabled: true,
  autosaveStatus: 'saved',
  revision: 0,

  hydrateProject: (projectId, manifest) =>
    set({
      projectId,
      manifest: cloneManifest(manifest),
      past: [],
      future: [],
      autosaveStatus: 'saved',
      revision: 0,
      playheadSec: 0,
      isPlaying: false,
    }),

  selectTarget: (selectedTarget) => set({ selectedTarget }),
  setPlayheadSec: (sec) => set({ playheadSec: Math.max(0, Math.round(sec * 100) / 100) }),
  stepPlayhead: (deltaSec, maxDurationSec) =>
    set((state) => {
      const next = Math.max(0, state.playheadSec + deltaSec);
      const clamped =
        maxDurationSec !== undefined ? Math.min(next, Math.max(0, maxDurationSec)) : next;
      return { playheadSec: Math.round(clamped * 100) / 100 };
    }),
  setPlaying: (isPlaying) => set({ isPlaying }),
  togglePlaying: () => set((state) => ({ isPlaying: !state.isPlaying })),
  toggleSnap: () => set((state) => ({ snapEnabled: !state.snapEnabled })),
  setAutosaveStatus: (autosaveStatus) => set({ autosaveStatus }),

  undo: () =>
    set((state) => {
      if (state.past.length === 0 || !state.manifest) return {};
      const previous = state.past[state.past.length - 1];
      const nextPast = state.past.slice(0, -1);
      return {
        manifest: cloneManifest(previous),
        past: nextPast,
        future: [cloneManifest(state.manifest), ...state.future].slice(0, MAX_HISTORY),
        autosaveStatus: 'unsaved',
        revision: state.revision + 1,
      };
    }),

  redo: () =>
    set((state) => {
      if (state.future.length === 0 || !state.manifest) return {};
      const next = state.future[0];
      const nextFuture = state.future.slice(1);
      return {
        manifest: cloneManifest(next),
        past: [...state.past, cloneManifest(state.manifest)].slice(-MAX_HISTORY),
        future: nextFuture,
        autosaveStatus: 'unsaved',
        revision: state.revision + 1,
      };
    }),

  replaceManifest: (manifest) =>
    set((state) => commitMutation(state, () => cloneManifest(manifest))),

  setAspectRatio: (aspectRatio) =>
    set((state) =>
      commitMutation(state, (draft) => {
        draft.output.aspectRatio = aspectRatio;
        return draft;
      }),
    ),

  setFitMode: (fitMode) =>
    set((state) =>
      commitMutation(state, (draft) => {
        draft.output.fitMode = fitMode;
        return draft;
      }),
    ),

  setPosterFrameSec: (sec) =>
    set((state) =>
      commitMutation(state, (draft) => {
        draft.output.posterFrameSec = Math.max(0, Math.round(sec * 100) / 100);
        return draft;
      }),
    ),

  assignSlotAsset: (slotKey, assetId, durationSec) =>
    set((state) =>
      commitMutation(state, (draft) => {
        draft.slots[slotKey] = {
          assetId,
          trimStartSec: 0,
          trimEndSec: durationSec && durationSec > 0 ? durationSec : null,
          volume: 1,
          muted: false,
          fadeInSec: 0,
          fadeOutSec: 0,
          transitionOut: { type: 'cut', durationSec: 0 },
        };
        return draft;
      }),
    ),

  clearSlot: (slotKey) =>
    set((state) =>
      commitMutation(state, (draft) => {
        draft.slots[slotKey] = null;
        return draft;
      }),
    ),

  updateSlot: (slotKey, patch) =>
    set((state) =>
      commitMutation(state, (draft) => {
        const current = draft.slots[slotKey];
        if (!current) return draft;
        draft.slots[slotKey] = { ...current, ...patch };
        return draft;
      }),
    ),

  setPipFlyer: (pipFlyer) =>
    set((state) =>
      commitMutation(state, (draft) => {
        draft.pipFlyer = pipFlyer ? { ...pipFlyer, window: clampNormalizedWindow(pipFlyer.window) } : null;
        return draft;
      }),
    ),

  updatePipFlyer: (patch) =>
    set((state) =>
      commitMutation(state, (draft) => {
        if (!draft.pipFlyer) return draft;
        const merged = { ...draft.pipFlyer, ...patch };
        merged.window = clampNormalizedWindow(patch.window ?? draft.pipFlyer.window);
        draft.pipFlyer = merged;
        return draft;
      }),
    ),

  setWatermark: (watermark) =>
    set((state) =>
      commitMutation(state, (draft) => {
        draft.watermark = watermark;
        return draft;
      }),
    ),

  updateWatermark: (patch) =>
    set((state) =>
      commitMutation(state, (draft) => {
        if (!draft.watermark) return draft;
        draft.watermark = { ...draft.watermark, ...patch };
        return draft;
      }),
    ),

  addScheduledTicker: (ticker) =>
    set((state) =>
      commitMutation(state, (draft) => {
        draft.tickers = [...draft.tickers, ticker];
        return draft;
      }),
    ),

  updateScheduledTicker: (id, patch) =>
    set((state) =>
      commitMutation(state, (draft) => {
        draft.tickers = draft.tickers.map((t) => (t.id === id ? { ...t, ...patch } : t));
        return draft;
      }),
    ),

  removeScheduledTicker: (id) =>
    set((state) =>
      commitMutation(state, (draft) => {
        draft.tickers = draft.tickers.filter((t) => t.id !== id);
        return draft;
      }),
    ),
}));
