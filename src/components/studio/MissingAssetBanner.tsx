'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useToast } from '@/components/ui';
import type { MissingAssetRef } from '@/lib/missing-assets';
import type { AssetRecord } from '@/lib/providers/types';
import type { SlotKey } from '@/lib/timeline';
import { useEditorStore } from '@/store/useEditorStore';

const SLOT_LABEL: Record<string, string> = {
  'slots.intro': 'Intro clip',
  'slots.main': 'Main video',
  'slots.cast': 'Cast / credits',
  'slots.outro': 'Outro clip',
  pipFlyer: 'Ad flyer (PiP)',
  watermark: 'Watermark',
};

interface MissingAssetBannerProps {
  projectId: string;
  assets: AssetRecord[];
}

/**
 * ui-spec.md §5 "Missing / Unlinked Asset": amber banner with a one-click
 * Relink Asset CTA, shown whenever the active manifest references an asset
 * that has been deleted or hasn't finished processing yet.
 */
export function MissingAssetBanner({ projectId, assets }: MissingAssetBannerProps) {
  const { toast } = useToast();
  const manifest = useEditorStore((s) => s.manifest);
  const revision = useEditorStore((s) => s.revision);
  const assignSlotAsset = useEditorStore((s) => s.assignSlotAsset);
  const updatePipFlyer = useEditorStore((s) => s.updatePipFlyer);
  const updateWatermark = useEditorStore((s) => s.updateWatermark);

  const [missing, setMissing] = useState<MissingAssetRef[]>([]);
  const [selection, setSelection] = useState<Record<string, string>>({});
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (!manifest) return;
    let cancelled = false;
    setChecking(true);
    fetch(`/api/projects/${encodeURIComponent(projectId)}/missing-assets`)
      .then((res) => (res.ok ? (res.json() as Promise<{ missing: MissingAssetRef[] }>) : null))
      .then((data) => {
        if (!cancelled && data) setMissing(data.missing);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
    // Re-check whenever the manifest changes (revision bumps on every edit)
    // or the tenant's asset library changes (a deletion/relink elsewhere).
  }, [projectId, manifest, revision, assets]);

  const readyAssetsByKind = useMemo(() => {
    const byKind = new Map<string, AssetRecord[]>();
    for (const asset of assets) {
      if (asset.status !== 'ready') continue;
      const list = byKind.get(asset.kind) ?? [];
      list.push(asset);
      byKind.set(asset.kind, list);
    }
    return byKind;
  }, [assets]);

  if (!missing.length) return null;

  const relink = (ref: MissingAssetRef) => {
    const replacementId = selection[ref.path];
    if (!replacementId) return;
    const replacement = assets.find((a) => a.id === replacementId);

    if (ref.path.startsWith('slots.')) {
      const slotKey = ref.path.split('.')[1] as SlotKey;
      assignSlotAsset(slotKey, replacementId, replacement?.durationSec ?? null);
    } else if (ref.path === 'pipFlyer') {
      updatePipFlyer({ assetId: replacementId });
    } else if (ref.path === 'watermark') {
      updateWatermark({ assetId: replacementId });
    }

    setMissing((prev) => prev.filter((m) => m.path !== ref.path));
    toast.success(
      'Asset relinked',
      `${SLOT_LABEL[ref.path] ?? ref.path} now points to the replacement asset. It will autosave shortly.`,
    );
  };

  return (
    <div className="flex flex-col gap-2 border-b border-semantic-warning/30 bg-semantic-warning/10 px-4 py-2">
      {missing.map((ref) => {
        const options = readyAssetsByKind.get(ref.expectedKind) ?? [];
        return (
          <div
            key={ref.path}
            className="flex flex-wrap items-center gap-2 text-sm text-studio-text"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-semantic-warning" aria-hidden="true" />
            <span>
              <strong>{SLOT_LABEL[ref.path] ?? ref.path}</strong>{' '}
              {ref.reason === 'deleted'
                ? 'is missing (the source asset was deleted).'
                : 'is still processing and isn\u2019t ready to render yet.'}
            </span>
            {ref.reason === 'deleted' && (
              <>
                <select
                  value={selection[ref.path] ?? ''}
                  onChange={(e) =>
                    setSelection((prev) => ({ ...prev, [ref.path]: e.target.value }))
                  }
                  className="rounded border border-studio-border bg-studio-bg px-2 py-1 text-xs text-studio-text"
                  aria-label={`Replacement asset for ${SLOT_LABEL[ref.path] ?? ref.path}`}
                >
                  <option value="">
                    {options.length ? 'Choose a replacement…' : 'No ready assets of this kind'}
                  </option>
                  {options.map((asset) => (
                    <option key={asset.id} value={asset.id}>
                      {asset.filename}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => relink(ref)}
                  disabled={!selection[ref.path]}
                  className="rounded bg-accent-cyan px-2 py-1 text-xs font-medium text-studio-bg disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Relink Asset
                </button>
              </>
            )}
          </div>
        );
      })}
      {checking && <span className="sr-only">Checking for missing assets…</span>}
    </div>
  );
}
