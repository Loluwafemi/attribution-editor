'use client';

import { useEffect, useState } from 'react';
import { Copy } from 'lucide-react';
import { ConfirmDialog, Modal, useToast } from '@/components/ui';
import { safeValidateManifest, type CompositionManifestV1 } from '@/lib/manifest';

interface JsonInspectorModalProps {
  open: boolean;
  onClose: () => void;
  manifest: CompositionManifestV1;
  onApply: (next: CompositionManifestV1) => void;
}

export function JsonInspectorModal({
  open,
  onClose,
  manifest,
  onApply,
}: JsonInspectorModalProps) {
  const { toast } = useToast();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pendingApply, setPendingApply] = useState<CompositionManifestV1 | null>(null);

  useEffect(() => {
    if (open) {
      setDraft(JSON.stringify(manifest, null, 2));
      setError(null);
    }
  }, [open, manifest]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(draft);
      toast.success('Copied JSON', 'CompositionManifestV1 copied to clipboard.');
    } catch {
      toast.warning('Copy blocked', 'Select the JSON text and copy manually.');
    }
  };

  const handleValidateAndConfirm = () => {
    try {
      const parsedJson = JSON.parse(draft) as unknown;
      const result = safeValidateManifest(parsedJson);
      if (!result.success) {
        setError(result.error.issues[0]?.message ?? 'Manifest schema validation failed');
        return;
      }
      setError(null);
      setPendingApply(result.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Invalid JSON syntax');
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="JSON / Agent Inspector"
        description="Single source of truth shared between the Studio UI and AI Agent REST/MCP APIs."
        size="xl"
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-md border border-studio-border bg-studio-elevated px-3 py-1.5 text-xs text-studio-text hover:border-accent-cyan"
            >
              <Copy className="h-3.5 w-3.5 text-accent-cyan" />
              Copy JSON
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md border border-studio-border bg-studio-elevated px-3 py-1.5 text-xs text-studio-text"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleValidateAndConfirm}
                className="rounded-md bg-accent-cyan px-3.5 py-1.5 text-xs font-semibold text-studio-canvas hover:bg-accent-cyan-hover"
              >
                Apply Manifest
              </button>
            </div>
          </div>
        }
      >
        <div className="space-y-2.5">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={18}
            spellCheck={false}
            className="w-full rounded-lg border border-studio-border bg-studio-canvas p-3.5 font-mono text-xs leading-relaxed text-studio-text outline-none focus:border-accent-cyan"
          />
          {error && (
            <p className="rounded border border-semantic-danger/40 bg-semantic-danger/10 px-3 py-2 text-xs text-semantic-danger">
              {error}
            </p>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingApply)}
        onClose={() => setPendingApply(null)}
        onConfirm={() => {
          if (pendingApply) {
            onApply(pendingApply);
            toast.success('Manifest applied', 'Updated timeline (Undo available with Ctrl/Cmd+Z).');
          }
          setPendingApply(null);
          onClose();
        }}
        title="Overwrite Active Manifest?"
        description="Applying this JSON replaces your current timeline state. You can revert with Undo (Ctrl/Cmd+Z)."
        confirmLabel="Apply Manifest"
        variant="primary"
      />
    </>
  );
}
