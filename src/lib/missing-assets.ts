import type { AssetKind } from '@/lib/uploads';
import type { CompositionManifestV1 } from '@/lib/manifest';

const SLOT_KEYS = ['intro', 'main', 'cast', 'outro'] as const;
type SlotKey = (typeof SLOT_KEYS)[number];

/** One place in the manifest that references an asset by id. */
export interface ManifestAssetRef {
  /** Dot-path into the manifest, e.g. "slots.main" or "watermark". */
  path: string;
  assetId: string;
  /** The asset kind that a replacement must match. */
  expectedKind: AssetKind;
}

/** Minimal asset shape this module needs (matches AssetRecord). */
export interface AssetAvailability {
  id: string;
  kind: AssetKind;
  status: 'pending_upload' | 'uploaded' | 'ready' | 'failed';
}

const SLOT_KIND: Record<SlotKey, AssetKind> = {
  intro: 'intro',
  main: 'main',
  cast: 'cast',
  outro: 'outro',
};

/** Every (path, assetId) reference a manifest currently holds, in a stable order. */
export function findManifestAssetRefs(manifest: CompositionManifestV1): ManifestAssetRef[] {
  const refs: ManifestAssetRef[] = [];

  for (const key of SLOT_KEYS) {
    const slot = manifest.slots[key];
    if (slot) {
      refs.push({ path: `slots.${key}`, assetId: slot.assetId, expectedKind: SLOT_KIND[key] });
    }
  }

  if (manifest.pipFlyer) {
    refs.push({ path: 'pipFlyer', assetId: manifest.pipFlyer.assetId, expectedKind: 'flyer' });
  }

  if (manifest.watermark) {
    refs.push({ path: 'watermark', assetId: manifest.watermark.assetId, expectedKind: 'watermark' });
  }

  return refs;
}

/** A manifest ref whose asset is absent from the tenant's library or not ready. */
export interface MissingAssetRef extends ManifestAssetRef {
  reason: 'deleted' | 'not_ready';
}

/**
 * Cross-references manifest asset ids against the tenant's current asset
 * list. Used by the "missing-asset relink" flow (ui-spec.md §5) to power the
 * amber "Relink Asset" banner.
 */
export function findMissingAssetRefs(
  manifest: CompositionManifestV1,
  tenantAssets: readonly AssetAvailability[],
): MissingAssetRef[] {
  const byId = new Map(tenantAssets.map((asset) => [asset.id, asset]));
  const missing: MissingAssetRef[] = [];

  for (const ref of findManifestAssetRefs(manifest)) {
    const asset = byId.get(ref.assetId);
    if (!asset) {
      missing.push({ ...ref, reason: 'deleted' });
    } else if (asset.status !== 'ready') {
      missing.push({ ...ref, reason: 'not_ready' });
    }
  }

  return missing;
}

/**
 * Returns a new manifest with every reference to `fromAssetId` replaced by
 * `toAssetId`. Pure/immutable so it can run equally on the client (optimistic
 * UI update before autosave) or the server.
 */
export function applyAssetRelink(
  manifest: CompositionManifestV1,
  fromAssetId: string,
  toAssetId: string,
): CompositionManifestV1 {
  const next: CompositionManifestV1 = {
    ...manifest,
    slots: { ...manifest.slots },
    pipFlyer: manifest.pipFlyer ? { ...manifest.pipFlyer } : manifest.pipFlyer,
    watermark: manifest.watermark ? { ...manifest.watermark } : manifest.watermark,
  };

  for (const key of SLOT_KEYS) {
    const slot = next.slots[key];
    if (slot && slot.assetId === fromAssetId) {
      next.slots[key] = { ...slot, assetId: toAssetId };
    }
  }

  if (next.pipFlyer && next.pipFlyer.assetId === fromAssetId) {
    next.pipFlyer = { ...next.pipFlyer, assetId: toAssetId };
  }

  if (next.watermark && next.watermark.assetId === fromAssetId) {
    next.watermark = { ...next.watermark, assetId: toAssetId };
  }

  return next;
}
