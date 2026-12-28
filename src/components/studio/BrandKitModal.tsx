'use client';

import { useEffect, useState } from 'react';
import { Modal, useToast } from '@/components/ui';
import type { AssetRecord, BrandKitRecord } from '@/lib/providers/types';

interface BrandKitModalProps {
  open: boolean;
  onClose: () => void;
  brandKit: BrandKitRecord | null;
  assets: AssetRecord[];
  onSaved: (kit: BrandKitRecord) => void;
}

export function BrandKitModal({
  open,
  onClose,
  brandKit,
  assets,
  onSaved,
}: BrandKitModalProps) {
  const { toast } = useToast();
  const [name, setName] = useState('Default Brand Kit');
  const [introAssetId, setIntroAssetId] = useState('');
  const [outroAssetId, setOutroAssetId] = useState('');
  const [watermarkAssetId, setWatermarkAssetId] = useState('');
  const [creatorName, setCreatorName] = useState('');
  const [copyrightNotice, setCopyrightNotice] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(brandKit?.name ?? 'Default Brand Kit');
    setIntroAssetId(brandKit?.introAssetId ?? '');
    setOutroAssetId(brandKit?.outroAssetId ?? '');
    setWatermarkAssetId(brandKit?.watermarkAssetId ?? '');
    const attr = (brandKit?.attributionJson ?? {}) as Record<string, unknown>;
    setCreatorName(typeof attr.creatorName === 'string' ? attr.creatorName : '');
    setCopyrightNotice(typeof attr.copyrightNotice === 'string' ? attr.copyrightNotice : '');
  }, [open, brandKit]);

  const intros = assets.filter((a) => a.kind === 'intro');
  const outros = assets.filter((a) => a.kind === 'outro');
  const watermarks = assets.filter((a) => a.kind === 'watermark');

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/brand-kits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: brandKit?.id,
          name: name.trim() || 'Default Brand Kit',
          isDefault: true,
          introAssetId: introAssetId || null,
          outroAssetId: outroAssetId || null,
          watermarkAssetId: watermarkAssetId || null,
          attributionJson: {
            creatorName: creatorName.trim() || undefined,
            copyrightNotice: copyrightNotice.trim() || undefined,
            embedMetadata: true,
          },
        }),
      });
      const data = (await res.json()) as { brandKit?: BrandKitRecord; error?: string };
      if (!res.ok || !data.brandKit) {
        throw new Error(data.error ?? 'Failed to save brand kit');
      }
      toast.success('Brand Kit saved', `"${data.brandKit.name}" updated.`);
      onSaved(data.brandKit);
      onClose();
    } catch (error) {
      toast.error('Save failed', error instanceof Error ? error.message : 'Unexpected error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Brand Kit Settings"
      description="Reusable defaults for intro, outro, watermark, and embedded attribution metadata."
      size="md"
      footer={
        <>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-md border border-studio-border bg-studio-elevated px-3.5 py-1.5 text-xs text-studio-text"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="rounded-md bg-accent-cyan px-3.5 py-1.5 text-xs font-semibold text-studio-canvas hover:bg-accent-cyan-hover disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Brand Kit'}
          </button>
        </>
      }
    >
      <div className="space-y-3.5">
        <div>
          <label className="mb-1 block text-[11px] text-studio-muted">Kit Name</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-md border border-studio-border bg-studio-canvas px-3 py-1.5 text-xs text-studio-text"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] text-studio-muted">Default Intro</label>
            <select
              value={introAssetId}
              onChange={(e) => setIntroAssetId(e.target.value)}
              className="w-full rounded-md border border-studio-border bg-studio-canvas px-2 py-1.5 text-xs text-studio-text"
            >
              <option value="">None</option>
              {intros.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.filename}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-studio-muted">Default Outro</label>
            <select
              value={outroAssetId}
              onChange={(e) => setOutroAssetId(e.target.value)}
              className="w-full rounded-md border border-studio-border bg-studio-canvas px-2 py-1.5 text-xs text-studio-text"
            >
              <option value="">None</option>
              {outros.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.filename}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-studio-muted">Watermark</label>
            <select
              value={watermarkAssetId}
              onChange={(e) => setWatermarkAssetId(e.target.value)}
              className="w-full rounded-md border border-studio-border bg-studio-canvas px-2 py-1.5 text-xs text-studio-text"
            >
              <option value="">None</option>
              {watermarks.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.filename}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] text-studio-muted">Creator Name</label>
            <input
              type="text"
              value={creatorName}
              onChange={(e) => setCreatorName(e.target.value)}
              placeholder="Channel / Studio Name"
              className="w-full rounded-md border border-studio-border bg-studio-canvas px-3 py-1.5 text-xs text-studio-text"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-studio-muted">Copyright Notice</label>
            <input
              type="text"
              value={copyrightNotice}
              onChange={(e) => setCopyrightNotice(e.target.value)}
              placeholder="© 2026 Studio"
              className="w-full rounded-md border border-studio-border bg-studio-canvas px-3 py-1.5 text-xs text-studio-text"
            />
          </div>
        </div>
      </div>
    </Modal>
  );
}
