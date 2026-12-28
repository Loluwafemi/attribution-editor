'use client';

import { useState } from 'react';
import { UploadCloud } from 'lucide-react';
import { Modal, useToast } from '@/components/ui';
import type { AssetRecord } from '@/lib/providers/types';
import { ASSET_KINDS, UPLOAD_POLICIES, type AssetKind } from '@/lib/uploads';

interface AssetUploadModalProps {
  open: boolean;
  onClose: () => void;
  defaultKind?: AssetKind;
  onUploaded: (asset: AssetRecord) => void;
}

export function AssetUploadModal({
  open,
  onClose,
  defaultKind = 'main',
  onUploaded,
}: AssetUploadModalProps) {
  const { toast } = useToast();
  const [kind, setKind] = useState<AssetKind>(defaultKind);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const policy = UPLOAD_POLICIES[kind];

  const handleSubmit = async () => {
    if (!file) {
      toast.warning('Select a file first', `Accepted: ${policy.allowedMimeTypes.join(', ')}`);
      return;
    }

    setUploading(true);
    try {
      const presignRes = await fetch('/api/assets/presign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind,
          filename: file.name,
          contentType: file.type || policy.allowedMimeTypes[0],
          sizeBytes: file.size || 1024,
        }),
      });
      const presignData = (await presignRes.json()) as {
        assetId?: string;
        uploadUrl?: string;
        directUploadSkipped?: boolean;
        error?: string;
      };
      if (!presignRes.ok || !presignData.assetId || !presignData.uploadUrl) {
        throw new Error(presignData.error ?? 'Presign request failed');
      }

      if (!presignData.directUploadSkipped) {
        const putRes = await fetch(presignData.uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': file.type || policy.allowedMimeTypes[0] },
          body: file,
        });
        if (!putRes.ok) {
          throw new Error('Direct object storage upload failed');
        }
      }

      const completeRes = await fetch(`/api/assets/${encodeURIComponent(presignData.assetId)}/complete`, {
        method: 'POST',
      });
      const completeData = (await completeRes.json()) as {
        asset?: AssetRecord;
        waveformQueued?: boolean;
        error?: string;
      };
      if (!completeRes.ok || !completeData.asset) {
        throw new Error(completeData.error ?? 'Failed to finalize upload');
      }

      toast.success(
        'Asset uploaded',
        completeData.waveformQueued
          ? `${completeData.asset.filename} ready (waveform peaks generated/queued).`
          : `${completeData.asset.filename} added to Brand Vault.`,
      );
      onUploaded(completeData.asset);
      setFile(null);
      onClose();
    } catch (error) {
      toast.error('Upload failed', error instanceof Error ? error.message : 'Unexpected error');
    } finally {
      setUploading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Upload Asset"
      description="Direct presigned upload scoped to your tenant storage prefix."
      size="md"
      footer={
        <>
          <button
            type="button"
            disabled={uploading}
            onClick={onClose}
            className="rounded-md border border-studio-border bg-studio-elevated px-3.5 py-1.5 text-xs text-studio-text"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={uploading || !file}
            onClick={handleSubmit}
            className="rounded-md bg-accent-cyan px-3.5 py-1.5 text-xs font-semibold text-studio-canvas hover:bg-accent-cyan-hover disabled:opacity-50"
          >
            {uploading ? 'Uploading...' : 'Upload Asset'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-studio-muted">
            Asset Kind
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {ASSET_KINDS.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setKind(item)}
                className={`rounded-md border px-2 py-1.5 text-xs capitalize transition ${
                  kind === item
                    ? 'border-accent-cyan bg-accent-cyan/15 font-semibold text-accent-cyan'
                    : 'border-studio-border bg-studio-canvas text-studio-muted hover:text-studio-text'
                }`}
              >
                {item}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[11px] text-studio-muted">{policy.label}</p>
        </div>

        <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-studio-border bg-studio-canvas/60 p-6 text-center transition hover:border-accent-cyan">
          <UploadCloud className="h-6 w-6 text-accent-cyan" />
          <p className="mt-2 text-xs font-medium text-studio-text">
            {file ? file.name : 'Choose a file to upload'}
          </p>
          <p className="mt-0.5 text-[11px] text-studio-muted">
            {file ? `${(file.size / 1024).toFixed(1)} KB` : policy.allowedMimeTypes.join(' · ')}
          </p>
          <input
            type="file"
            className="hidden"
            accept={policy.allowedMimeTypes.join(',')}
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
        </label>
      </div>
    </Modal>
  );
}
