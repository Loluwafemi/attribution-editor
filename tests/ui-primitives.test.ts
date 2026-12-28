import { describe, expect, it } from 'vitest';
import { getDefaultToastDuration } from '@/components/ui/ToastProvider';
import {
  KEYBOARD_SHORTCUTS,
  MOBILE_EDITOR_TABS,
  shouldIgnoreShortcutEvent,
} from '@/lib/shortcuts';

describe('Phase 2 UI primitives & shortcuts', () => {
  it('defines all required keyboard shortcuts from ui-spec.md', () => {
    const ids = KEYBOARD_SHORTCUTS.map((s) => s.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'play-pause',
        'step-back',
        'pause',
        'step-forward',
        'frame-nudge',
        'undo',
        'redo',
        'shortcuts',
      ]),
    );
  });

  it('defines the exact mobile tabbed editor order', () => {
    expect(MOBILE_EDITOR_TABS).toEqual([
      'Intro',
      'Main',
      'Flyer/PiP',
      'Tickers',
      'Credits',
      'Outro',
      'Export',
    ]);
  });

  it('ignores shortcuts inside editable fields', () => {
    expect(shouldIgnoreShortcutEvent({ tagName: 'INPUT' } as unknown as EventTarget)).toBe(true);
    expect(shouldIgnoreShortcutEvent({ tagName: 'TEXTAREA' } as unknown as EventTarget)).toBe(true);
    expect(shouldIgnoreShortcutEvent({ tagName: 'SELECT' } as unknown as EventTarget)).toBe(true);
    expect(
      shouldIgnoreShortcutEvent({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget),
    ).toBe(true);
    expect(shouldIgnoreShortcutEvent({ tagName: 'BUTTON' } as unknown as EventTarget)).toBe(false);
    expect(shouldIgnoreShortcutEvent(null)).toBe(false);
  });

  it('keeps error toasts persistent and auto-dismisses non-errors', () => {
    expect(getDefaultToastDuration('error')).toBeNull();
    expect(getDefaultToastDuration('warning')).toBeGreaterThan(0);
    expect(getDefaultToastDuration('success')).toBeGreaterThan(0);
    expect(getDefaultToastDuration('info')).toBeGreaterThan(0);
  });
});
