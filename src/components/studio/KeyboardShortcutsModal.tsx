'use client';

import { Modal } from '@/components/ui';
import { KEYBOARD_SHORTCUTS, type ShortcutDefinition } from '@/lib/shortcuts';

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const CATEGORIES: readonly ShortcutDefinition['category'][] = ['Playback', 'Editing', 'General'];

export function KeyboardShortcutsModal({ open, onClose }: KeyboardShortcutsModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Keyboard Shortcuts"
      description="Studio controls for fast playback, editing, and navigation."
      size="md"
      footer={
        <button
          type="button"
          onClick={onClose}
          className="rounded-md bg-accent-cyan px-3.5 py-1.5 text-xs font-semibold text-studio-canvas transition hover:bg-accent-cyan-hover"
        >
          Done
        </button>
      }
    >
      <div className="space-y-5">
        {CATEGORIES.map((category) => {
          const items = KEYBOARD_SHORTCUTS.filter((s) => s.category === category);
          return (
            <section key={category}>
              <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-studio-muted">
                {category}
              </h3>
              <ul className="divide-y divide-studio-border rounded-lg border border-studio-border bg-studio-canvas/60">
                {items.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-xs"
                  >
                    <span className="text-studio-text">{item.description}</span>
                    <span className="flex shrink-0 items-center gap-1">
                      {item.keys.map((key, idx) => (
                        <span key={`${item.id}-${key}`} className="flex items-center gap-1">
                          {idx > 0 && <span className="text-[10px] text-studio-muted">+</span>}
                          <kbd className="rounded border border-studio-border bg-studio-elevated px-2 py-0.5 font-mono text-[11px] text-accent-cyan">
                            {key}
                          </kbd>
                        </span>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </Modal>
  );
}
