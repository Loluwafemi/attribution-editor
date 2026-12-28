'use client';

import { AlertTriangle } from 'lucide-react';
import { Modal } from './Modal';

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary';
  busy?: boolean;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  busy = false,
}: ConfirmDialogProps) {
  const isDanger = variant === 'danger';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      closeOnBackdropClick={!busy}
      footer={
        <>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-md border border-studio-border bg-studio-elevated px-3.5 py-2 text-xs font-medium text-studio-text transition hover:border-studio-muted disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold transition disabled:opacity-50 ${
              isDanger
                ? 'bg-semantic-danger text-white hover:bg-semantic-danger/90'
                : 'bg-accent-cyan text-studio-canvas hover:bg-accent-cyan-hover'
            }`}
          >
            {busy ? 'Working...' : confirmLabel}
          </button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        <div
          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
            isDanger
              ? 'border-semantic-danger/30 bg-semantic-danger/10 text-semantic-danger'
              : 'border-accent-cyan/30 bg-accent-cyan/10 text-accent-cyan'
          }`}
        >
          <AlertTriangle className="h-4 w-4" />
        </div>
        <p className="text-sm leading-relaxed text-studio-muted">{description}</p>
      </div>
    </Modal>
  );
}
