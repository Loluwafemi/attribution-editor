import type { BrandKitUpsertInput } from '@/lib/brand-kit';
import type { DriveSyncResult } from '@/lib/drive/client';
import type { CompositionManifestV1 } from '@/lib/manifest';
import type { NewsTickerCreateInput, NewsTickerUpdateInput } from '@/lib/tickers';
import type { AssetKind, PresignUploadInput } from '@/lib/uploads';

export type DataMode = 'mock' | 'live';

export interface SessionUser {
  userId: string;
  tenantId: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  role: 'owner' | 'editor' | 'viewer';
  isGuest: boolean;
}

export interface TenantRecord {
  id: string;
  name: string;
  slug: string;
  planTier: 'free' | 'pro';
  quotaRenderMinutes: number;
  retentionDays: number;
}

export interface AssetRecord {
  id: string;
  tenantId: string;
  kind: AssetKind;
  filename: string;
  contentType: string;
  sizeBytes: number;
  storageKey: string;
  waveformKey: string | null;
  waveformPeaks?: number[] | null;
  durationSec: number | null;
  fps: number | null;
  width: number | null;
  height: number | null;
  audioChannels: number | null;
  status: 'pending_upload' | 'uploaded' | 'ready' | 'failed';
}

export interface PresignedUploadResult {
  assetId: string;
  uploadUrl: string;
  storageKey: string;
  directUploadSkipped: boolean;
}

export interface CompleteUploadResult {
  asset: AssetRecord;
  waveformQueued: boolean;
  waveformPeaks: number[] | null;
}

export interface BrandKitRecord {
  id: string;
  tenantId: string;
  name: string;
  isDefault: boolean;
  introAssetId: string | null;
  outroAssetId: string | null;
  watermarkAssetId: string | null;
  watermarkConfigJson: Record<string, unknown> | null;
  attributionJson: Record<string, unknown> | null;
}

export interface NewsTickerRecord {
  id: string;
  tenantId: string;
  name: string;
  itemsJson: string[];
  speedPxPerSec: number;
  position: 'top' | 'bottom';
  heightPx: number;
  bgColor: string;
  textColor: string;
  accentColor: string;
  separator: string;
  loopCount: number;
}

export interface ProjectRecord {
  id: string;
  tenantId: string;
  name: string;
  activeManifestJson: CompositionManifestV1;
  autosavedAt: Date | null;
}

export interface RenderJobRecord {
  id: string;
  tenantId: string;
  projectId: string;
  idempotencyKey: string;
  stage:
    | 'QUEUED'
    | 'PROBING'
    | 'NORMALIZING'
    | 'COMPOSITING'
    | 'UPLOADING'
    | 'COMPLETED'
    | 'FAILED';
  progressPct: number;
  outputKey: string | null;
  posterKey: string | null;
  errorCode: string | null;
}

export interface ApiKeyAuthRecord {
  id: string;
  tenantId: string;
  name: string;
  scopes: string[];
}

export interface DataProviders {
  mode: DataMode;
  auth: {
    getSession(): Promise<SessionUser | null>;
  };
  tenants: {
    getById(tenantId: string): Promise<TenantRecord | null>;
  };
  assets: {
    listByTenant(tenantId: string, kind?: AssetKind): Promise<AssetRecord[]>;
    createPresignedUpload(
      tenantId: string,
      input: PresignUploadInput,
    ): Promise<PresignedUploadResult>;
    completeUpload(tenantId: string, assetId: string): Promise<CompleteUploadResult | null>;
    deleteById(tenantId: string, assetId: string): Promise<boolean>;
  };
  brandKits: {
    listByTenant(tenantId: string): Promise<BrandKitRecord[]>;
    upsert(tenantId: string, input: BrandKitUpsertInput): Promise<BrandKitRecord>;
  };
  tickers: {
    listByTenant(tenantId: string): Promise<NewsTickerRecord[]>;
    create(tenantId: string, input: NewsTickerCreateInput): Promise<NewsTickerRecord>;
    update(
      tenantId: string,
      tickerId: string,
      input: NewsTickerUpdateInput,
    ): Promise<NewsTickerRecord | null>;
    deleteById(tenantId: string, tickerId: string): Promise<boolean>;
  };
  drive: {
    getStatus(tenantId: string, userId: string): Promise<DriveSyncResult>;
    syncWorkspace(tenantId: string, userId: string): Promise<DriveSyncResult>;
    disconnect(tenantId: string, userId: string): Promise<boolean>;
  };
  projects: {
    getById(tenantId: string, projectId: string): Promise<ProjectRecord | null>;
    saveManifest(
      tenantId: string,
      projectId: string,
      manifest: CompositionManifestV1,
    ): Promise<ProjectRecord | null>;
  };
  renders: {
    listByProject(tenantId: string, projectId: string): Promise<RenderJobRecord[]>;
    getById(tenantId: string, jobId: string): Promise<RenderJobRecord | null>;
    enqueue(
      tenantId: string,
      input: {
        projectId: string;
        idempotencyKey: string;
        manifest: CompositionManifestV1;
        preset: string;
      },
    ): Promise<{ job: RenderJobRecord; deduplicated: boolean }>;
    cancel(tenantId: string, jobId: string): Promise<RenderJobRecord | null>;
  };
  apiKeys: {
    listByTenant(tenantId: string): Promise<ApiKeyRecord[]>;
    authenticate(plaintextToken: string): Promise<ApiKeyAuthRecord | null>;
    create(
      tenantId: string,
      input: { name: string; scopes: string[]; expiresInDays?: number },
    ): Promise<{ key: ApiKeyRecord; plaintextToken: string }>;
    revoke(tenantId: string, keyId: string): Promise<boolean>;
  };
}

export interface ApiKeyRecord {
  id: string;
  tenantId: string;
  name: string;
  prefix: string;
  scopes: string[];
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}
