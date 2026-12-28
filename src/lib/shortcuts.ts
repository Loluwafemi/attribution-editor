export interface ShortcutDefinition {
  id: string;
  category: 'Playback' | 'Editing' | 'General';
  keys: string[];
  description: string;
}

export const KEYBOARD_SHORTCUTS: readonly ShortcutDefinition[] = [
  { id: 'play-pause', category: 'Playback', keys: ['Space'], description: 'Play / Pause preview' },
  { id: 'step-back', category: 'Playback', keys: ['J'], description: 'Step back' },
  { id: 'pause', category: 'Playback', keys: ['K'], description: 'Pause playback' },
  { id: 'step-forward', category: 'Playback', keys: ['L'], description: 'Step forward' },
  {
    id: 'frame-nudge',
    category: 'Playback',
    keys: ['←', '→'],
    description: 'Frame-by-frame nudge',
  },
  { id: 'undo', category: 'Editing', keys: ['Ctrl/Cmd', 'Z'], description: 'Undo last change' },
  {
    id: 'redo',
    category: 'Editing',
    keys: ['Ctrl/Cmd', 'Shift', 'Z'],
    description: 'Redo last change',
  },
  {
    id: 'shortcuts',
    category: 'General',
    keys: ['?'],
    description: 'Open Keyboard Shortcuts cheatsheet',
  },
] as const;

export const MOBILE_EDITOR_TABS = [
  'Intro',
  'Main',
  'Flyer/PiP',
  'Tickers',
  'Credits',
  'Outro',
  'Export',
] as const;

export type MobileEditorTab = (typeof MOBILE_EDITOR_TABS)[number];

export function shouldIgnoreShortcutEvent(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: string; isContentEditable?: boolean };
  if (el.isContentEditable) return true;
  const tag = el.tagName?.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}
