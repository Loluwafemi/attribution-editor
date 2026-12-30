import crypto from 'node:crypto';
import type { CompositionManifestV1 } from '@/lib/manifest';
import {
  buildAssetStorageKey,
  buildRenderOutputKey,
  buildRenderPosterKey,
  buildWaveformStorageKey,
} from '@/db/tenant-scope';
import type { DriveSyncResult } from '@/lib/drive/client';
import {
  generateApiKeyToken,
  hashApiKey,
  verifyApiKeyHash,
} from '@/lib/auth/api-keys';
import { getNextHappyPathStage, STAGE_PROGRESS_PCT } from '@/lib/render/state-machine';
import { assertActiveJobCapAvailable } from '@/lib/render/quota';
import { resetRateLimiterForTests } from '@/lib/rate-limit';
import { generateSyntheticWaveformPeaks, isVideoContentType } from '@/lib/uploads';
import type {
  ApiKeyRecord,
  AssetRecord,
  BrandKitRecord,
  DataProviders,
  NewsTickerRecord,
  ProjectRecord,
  RenderJobRecord,
  SessionUser,
  TenantRecord,
} from './types';

export const GUEST_TENANT_ID = 'guest-demo';

export const GUEST_SESSION_USER: SessionUser = {
  userId: 'user-guest-demo',
  tenantId: GUEST_TENANT_ID,
  email: 'guest@attribution-editor.local',
  name: 'Guest Creator',
  avatarUrl: null,
  role: 'owner',
  isGuest: true,
};

const MOCK_TENANT: TenantRecord = {
  id: GUEST_TENANT_ID,
  name: 'Guest Demo Studio',
  slug: 'guest-demo',
  planTier: 'free',
  quotaRenderMinutes: 60,
  retentionDays: 7,
};

function createSeedAssets(): AssetRecord[] {
  return [
    {
      id: 'asset-intro-1',
      tenantId: GUEST_TENANT_ID,
      kind: 'intro',
      filename: 'studio-intro.mp4',
      contentType: 'video/mp4',
      sizeBytes: 4_200_000,
      storageKey: buildAssetStorageKey(GUEST_TENANT_ID, 'asset-intro-1', 'studio-intro.mp4'),
      waveformKey: buildWaveformStorageKey(GUEST_TENANT_ID, 'asset-intro-1'),
      waveformPeaks: generateSyntheticWaveformPeaks('asset-intro-1'),
      durationSec: 4,
      fps: 30,
      width: 1920,
      height: 1080,
      audioChannels: 2,
      status: 'ready',
    },
    {
      id: 'asset-main-1',
      tenantId: GUEST_TENANT_ID,
      kind: 'main',
      filename: 'keynote-talk.mp4',
      contentType: 'video/mp4',
      sizeBytes: 48_500_000,
      storageKey: buildAssetStorageKey(GUEST_TENANT_ID, 'asset-main-1', 'keynote-talk.mp4'),
      waveformKey: buildWaveformStorageKey(GUEST_TENANT_ID, 'asset-main-1'),
      waveformPeaks: generateSyntheticWaveformPeaks('asset-main-1'),
      durationSec: 90,
      fps: 30,
      width: 1920,
      height: 1080,
      audioChannels: 2,
      status: 'ready',
    },
    {
      id: 'asset-flyer-1',
      tenantId: GUEST_TENANT_ID,
      kind: 'flyer',
      filename: 'sponsor-card.png',
      contentType: 'image/png',
      sizeBytes: 640_000,
      storageKey: buildAssetStorageKey(GUEST_TENANT_ID, 'asset-flyer-1', 'sponsor-card.png'),
      waveformKey: null,
      waveformPeaks: null,
      durationSec: null,
      fps: null,
      width: 1920,
      height: 1080,
      audioChannels: null,
      status: 'ready',
    },
    {
      id: 'asset-watermark-1',
      tenantId: GUEST_TENANT_ID,
      kind: 'watermark',
      filename: 'channel-bug.png',
      contentType: 'image/png',
      sizeBytes: 95_000,
      storageKey: buildAssetStorageKey(GUEST_TENANT_ID, 'asset-watermark-1', 'channel-bug.png'),
      waveformKey: null,
      waveformPeaks: null,
      durationSec: null,
      fps: null,
      width: 512,
      height: 512,
      audioChannels: null,
      status: 'ready',
    },
    {
      id: 'asset-outro-1',
      tenantId: GUEST_TENANT_ID,
      kind: 'outro',
      filename: 'studio-outro.mp4',
      contentType: 'video/mp4',
      sizeBytes: 3_100_000,
      storageKey: buildAssetStorageKey(GUEST_TENANT_ID, 'asset-outro-1', 'studio-outro.mp4'),
      waveformKey: buildWaveformStorageKey(GUEST_TENANT_ID, 'asset-outro-1'),
      waveformPeaks: generateSyntheticWaveformPeaks('asset-outro-1'),
      durationSec: 5,
      fps: 30,
      width: 1920,
      height: 1080,
      audioChannels: 2,
      status: 'ready',
    },
  ];
}

function createSeedBrandKits(): BrandKitRecord[] {
  return [
    {
      id: 'brandkit-default-1',
      tenantId: GUEST_TENANT_ID,
      name: 'Guest Studio Default',
      isDefault: true,
      introAssetId: 'asset-intro-1',
      outroAssetId: 'asset-outro-1',
      watermarkAssetId: 'asset-watermark-1',
      watermarkConfigJson: {
        position: 'top-right',
        opacity: 0.85,
        scale: 0.14,
        marginPx: 24,
      },
      attributionJson: {
        creatorName: 'Guest Creator',
        copyrightNotice: '© 2026 Guest Demo Studio',
        embedMetadata: true,
      },
    },
  ];
}

function createSeedTickers(): NewsTickerRecord[] {
  return [
    {
      id: 'ticker-breaking-1',
      tenantId: GUEST_TENANT_ID,
      name: 'Studio Updates',
      itemsJson: [
        'Subscribe for weekly attribution-ready creator templates',
        'New multi-ticker scheduler live in Studio Slate',
      ],
      speedPxPerSec: 90,
      position: 'bottom',
      heightPx: 44,
      bgColor: '#0B0D10',
      textColor: '#F3F6FA',
      accentColor: '#06B6D4',
      separator: ' • ',
      loopCount: 0,
    },
  ];
}

function createSeedDriveState(): DriveSyncResult {
  return {
    connected: true,
    folderId: 'mock-drive-folder-guest-demo',
    lastSyncedAt: '2026-12-28T12:00:00.000Z',
    tokenExpired: false,
  };
}

const MOCK_MANIFEST: CompositionManifestV1 = {
  version: '1.0',
  tenantId: GUEST_TENANT_ID,
  projectId: 'project-demo-1',
  output: {
    resolution: '1080p',
    aspectRatio: '16:9',
    fitMode: 'fit',
    fps: 30,
    format: 'mp4',
    posterFrameSec: 12,
  },
  slots: {
    intro: {
      assetId: 'asset-intro-1',
      trimStartSec: 0,
      trimEndSec: 4,
      volume: 1,
      muted: false,
      fadeInSec: 0,
      fadeOutSec: 0.3,
      transitionOut: { type: 'cross_dissolve', durationSec: 0.5 },
    },
    main: {
      assetId: 'asset-main-1',
      trimStartSec: 0,
      trimEndSec: null,
      volume: 1,
      muted: false,
      fadeInSec: 0,
      fadeOutSec: 0.5,
      transitionOut: { type: 'cut', durationSec: 0 },
    },
    cast: null,
    outro: {
      assetId: 'asset-outro-1',
      trimStartSec: 0,
      trimEndSec: 5,
      volume: 1,
      muted: false,
      fadeInSec: 0.2,
      fadeOutSec: 0.5,
    },
  },
  pipFlyer: {
    assetId: 'asset-flyer-1',
    startSec: 15,
    durationSec: 10,
    window: { x: 0.08, y: 0.14, width: 0.52, height: 0.52, borderRadiusPx: 12 },
    duckMainAudioDb: -6,
  },
  watermark: {
    assetId: 'asset-watermark-1',
    position: 'top-right',
    opacity: 0.85,
    scale: 0.14,
    marginPx: 24,
    animated: false,
  },
  tickers: [
    {
      id: 'sched-ticker-1',
      tickerId: 'ticker-breaking-1',
      scope: 'full_video',
      startSec: 4,
      endSec: 60,
      position: 'bottom',
      opacity: 0.95,
      zIndex: 10,
    },
  ],
  audioPolicy: {
    sampleRate: 48000,
    normalizeLoudness: true,
    targetLufs: -14,
  },
  attribution: {
    creatorName: 'Guest Creator',
    copyrightNotice: '© 2026 Guest Demo Studio',
    embedMetadata: true,
  },
};

const MOCK_PROJECT: ProjectRecord = {
  id: 'project-demo-1',
  tenantId: GUEST_TENANT_ID,
  name: 'Attribution Launch Demo',
  activeManifestJson: MOCK_MANIFEST,
  autosavedAt: new Date('2026-12-28T12:00:00.000Z'),
};

const MOCK_RENDERS: RenderJobRecord[] = [
  {
    id: 'job-demo-1',
    tenantId: GUEST_TENANT_ID,
    projectId: 'project-demo-1',
    idempotencyKey: 'idem-demo-1',
    stage: 'COMPLETED',
    progressPct: 100,
    outputKey: buildRenderOutputKey(GUEST_TENANT_ID, 'job-demo-1', 'mp4'),
    posterKey: buildRenderPosterKey(GUEST_TENANT_ID, 'job-demo-1'),
    errorCode: null,
  },
];

interface MockStore {
  assets: AssetRecord[];
  brandKits: BrandKitRecord[];
  tickers: NewsTickerRecord[];
  renders: RenderJobRecord[];
  apiKeys: ApiKeyRecord[];
  apiKeyHashes: Map<string, string>;
  driveByKey: Map<string, DriveSyncResult>;
}

const globalForMock = globalThis as typeof globalThis & { __aveMockStore?: MockStore };

function getMockStore(): MockStore {
  if (!globalForMock.__aveMockStore) {
    globalForMock.__aveMockStore = {
      assets: createSeedAssets(),
      brandKits: createSeedBrandKits(),
      tickers: createSeedTickers(),
      renders: MOCK_RENDERS.map((r) => ({ ...r })),
      apiKeys: [],
      apiKeyHashes: new Map(),
      driveByKey: new Map([[`${GUEST_TENANT_ID}:${GUEST_SESSION_USER.userId}`, createSeedDriveState()]]),
    };
  }
  return globalForMock.__aveMockStore;
}

export function resetMockStore() {
  globalForMock.__aveMockStore = {
    assets: createSeedAssets(),
    brandKits: createSeedBrandKits(),
    tickers: createSeedTickers(),
    renders: MOCK_RENDERS.map((r) => ({ ...r })),
    apiKeys: [],
    apiKeyHashes: new Map(),
    driveByKey: new Map([[`${GUEST_TENANT_ID}:${GUEST_SESSION_USER.userId}`, createSeedDriveState()]]),
  };
  // Keep the in-memory rate limiter (mock/dev backend) from accumulating
  // counts across unrelated tests that each reset the mock store.
  resetRateLimiterForTests();
}

export function createMockProviders(): DataProviders {
  const store = getMockStore();

  return {
    mode: 'mock',
    auth: {
      async getSession() {
        return GUEST_SESSION_USER;
      },
    },
    tenants: {
      async getById(tenantId) {
        return tenantId === MOCK_TENANT.id ? MOCK_TENANT : null;
      },
    },
    assets: {
      async listByTenant(tenantId, kind) {
        return store.assets.filter(
          (asset) => asset.tenantId === tenantId && (!kind || asset.kind === kind),
        );
      },
      async createPresignedUpload(tenantId, input) {
        const assetId = `asset_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
        const storageKey = buildAssetStorageKey(tenantId, assetId, input.filename);
        const record: AssetRecord = {
          id: assetId,
          tenantId,
          kind: input.kind,
          filename: input.filename,
          contentType: input.contentType,
          sizeBytes: input.sizeBytes,
          storageKey,
          waveformKey: null,
          waveformPeaks: null,
          durationSec: isVideoContentType(input.contentType) ? 30 : null,
          fps: isVideoContentType(input.contentType) ? 30 : null,
          width: 1920,
          height: 1080,
          audioChannels: isVideoContentType(input.contentType) ? 2 : null,
          status: 'pending_upload',
        };
        store.assets.push(record);
        return {
          assetId,
          uploadUrl: `mock://upload/${storageKey}`,
          storageKey,
          directUploadSkipped: true,
        };
      },
      async completeUpload(tenantId, assetId) {
        const target = store.assets.find((a) => a.tenantId === tenantId && a.id === assetId);
        if (!target) return null;
        const isVideo = isVideoContentType(target.contentType);
        target.status = 'ready';
        if (isVideo) {
          target.waveformKey = buildWaveformStorageKey(tenantId, assetId);
          target.waveformPeaks = generateSyntheticWaveformPeaks(assetId);
        }
        return {
          asset: { ...target },
          waveformQueued: isVideo,
          waveformPeaks: target.waveformPeaks ?? null,
        };
      },
      async deleteById(tenantId, assetId) {
        const idx = store.assets.findIndex((a) => a.tenantId === tenantId && a.id === assetId);
        if (idx === -1) return false;
        store.assets.splice(idx, 1);
        return true;
      },
    },
    brandKits: {
      async listByTenant(tenantId) {
        return store.brandKits.filter((kit) => kit.tenantId === tenantId);
      },
      async upsert(tenantId, input) {
        const existingIdx = input.id
          ? store.brandKits.findIndex((k) => k.tenantId === tenantId && k.id === input.id)
          : store.brandKits.findIndex((k) => k.tenantId === tenantId && k.isDefault);

        if (input.isDefault) {
          for (const kit of store.brandKits) {
            if (kit.tenantId === tenantId) kit.isDefault = false;
          }
        }

        const record: BrandKitRecord = {
          id:
            existingIdx >= 0
              ? store.brandKits[existingIdx].id
              : (input.id ?? `brandkit_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`),
          tenantId,
          name: input.name,
          isDefault: input.isDefault,
          introAssetId: input.introAssetId ?? null,
          outroAssetId: input.outroAssetId ?? null,
          watermarkAssetId: input.watermarkAssetId ?? null,
          watermarkConfigJson: input.watermarkConfigJson ?? null,
          attributionJson: input.attributionJson ?? null,
        };

        if (existingIdx >= 0) {
          store.brandKits[existingIdx] = record;
        } else {
          store.brandKits.push(record);
        }
        return record;
      },
    },
    tickers: {
      async listByTenant(tenantId) {
        return store.tickers.filter((ticker) => ticker.tenantId === tenantId);
      },
      async create(tenantId, input) {
        const record: NewsTickerRecord = {
          id: `ticker_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
          tenantId,
          name: input.name,
          itemsJson: input.items,
          speedPxPerSec: input.speedPxPerSec,
          position: input.position,
          heightPx: input.heightPx,
          bgColor: input.bgColor,
          textColor: input.textColor,
          accentColor: input.accentColor,
          separator: input.separator,
          loopCount: input.loopCount,
        };
        store.tickers.push(record);
        return record;
      },
      async update(tenantId, tickerId, input) {
        const target = store.tickers.find((t) => t.tenantId === tenantId && t.id === tickerId);
        if (!target) return null;
        if (input.name !== undefined) target.name = input.name;
        if (input.items !== undefined) target.itemsJson = input.items;
        if (input.speedPxPerSec !== undefined) target.speedPxPerSec = input.speedPxPerSec;
        if (input.position !== undefined) target.position = input.position;
        if (input.heightPx !== undefined) target.heightPx = input.heightPx;
        if (input.bgColor !== undefined) target.bgColor = input.bgColor;
        if (input.textColor !== undefined) target.textColor = input.textColor;
        if (input.accentColor !== undefined) target.accentColor = input.accentColor;
        if (input.separator !== undefined) target.separator = input.separator;
        if (input.loopCount !== undefined) target.loopCount = input.loopCount;
        return { ...target };
      },
      async deleteById(tenantId, tickerId) {
        const idx = store.tickers.findIndex((t) => t.tenantId === tenantId && t.id === tickerId);
        if (idx === -1) return false;
        store.tickers.splice(idx, 1);
        return true;
      },
    },
    drive: {
      async getStatus(tenantId, userId) {
        return (
          store.driveByKey.get(`${tenantId}:${userId}`) ?? {
            connected: false,
            folderId: null,
            lastSyncedAt: null,
            tokenExpired: false,
          }
        );
      },
      async syncWorkspace(tenantId, userId) {
        const key = `${tenantId}:${userId}`;
        const current = store.driveByKey.get(key);
        if (!current?.connected) {
          return {
            connected: false,
            folderId: null,
            lastSyncedAt: null,
            tokenExpired: false,
            errorCode: 'DRIVE_NOT_CONNECTED',
          };
        }
        const updated: DriveSyncResult = {
          ...current,
          lastSyncedAt: new Date().toISOString(),
          tokenExpired: false,
          syncedFiles: ['manifest.json', 'tickers.json', 'brand-vault.json'],
        };
        store.driveByKey.set(key, updated);
        return updated;
      },
      async disconnect(tenantId, userId) {
        const key = `${tenantId}:${userId}`;
        store.driveByKey.set(key, {
          connected: false,
          folderId: null,
          lastSyncedAt: null,
          tokenExpired: false,
        });
        return true;
      },
    },
    projects: {
      async getById(tenantId, projectId) {
        return MOCK_PROJECT.tenantId === tenantId && MOCK_PROJECT.id === projectId
          ? { ...MOCK_PROJECT }
          : null;
      },
      async saveManifest(tenantId, projectId, manifest) {
        if (MOCK_PROJECT.tenantId !== tenantId || MOCK_PROJECT.id !== projectId) {
          return null;
        }
        MOCK_PROJECT.activeManifestJson = { ...manifest, tenantId };
        MOCK_PROJECT.autosavedAt = new Date();
        return { ...MOCK_PROJECT };
      },
    },
    renders: {
      async listByProject(tenantId, projectId) {
        return store.renders.filter(
          (job) => job.tenantId === tenantId && job.projectId === projectId,
        );
      },
      async getById(tenantId, jobId) {
        const job = store.renders.find((j) => j.tenantId === tenantId && j.id === jobId);
        if (!job) return null;
        // Advance mock render stage deterministically on each poll to drive live progress toasts.
        if (job.stage !== 'COMPLETED' && job.stage !== 'FAILED') {
          const next = getNextHappyPathStage(job.stage);
          job.stage = next;
          job.progressPct = STAGE_PROGRESS_PCT[next];
          if (next === 'COMPLETED') {
            job.outputKey = buildRenderOutputKey(tenantId, job.id, 'mp4');
            job.posterKey = buildRenderPosterKey(tenantId, job.id);
          }
        }
        return { ...job };
      },
      async enqueue(tenantId, input) {
        const existing = store.renders.find(
          (j) => j.tenantId === tenantId && j.idempotencyKey === input.idempotencyKey,
        );
        if (existing) {
          return { job: { ...existing }, deduplicated: true };
        }
        assertActiveJobCapAvailable(
          store.renders.filter((j) => j.tenantId === tenantId).map((j) => j.stage),
        );
        const jobId = `job_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
        const job: RenderJobRecord = {
          id: jobId,
          tenantId,
          projectId: input.projectId,
          idempotencyKey: input.idempotencyKey,
          stage: 'QUEUED',
          progressPct: STAGE_PROGRESS_PCT.QUEUED,
          outputKey: null,
          posterKey: null,
          errorCode: null,
        };
        store.renders.push(job);
        return { job: { ...job }, deduplicated: false };
      },
      async cancel(tenantId, jobId) {
        const job = store.renders.find((j) => j.tenantId === tenantId && j.id === jobId);
        if (!job) return null;
        if (job.stage === 'COMPLETED' || job.stage === 'FAILED') {
          return { ...job };
        }
        job.stage = 'FAILED';
        job.progressPct = 0;
        job.errorCode = 'CANCELLED_BY_USER';
        return { ...job };
      },
    },
    apiKeys: {
      async listByTenant(tenantId) {
        return store.apiKeys.filter((k) => k.tenantId === tenantId && !k.revokedAt);
      },
      async authenticate(plaintextToken) {
        if (!plaintextToken.startsWith('ave_')) return null;
        const key = store.apiKeys.find(
          (candidate) =>
            !candidate.revokedAt &&
            (!candidate.expiresAt || new Date(candidate.expiresAt).getTime() > Date.now()) &&
            verifyApiKeyHash(
              plaintextToken,
              store.apiKeyHashes.get(candidate.id) ?? '',
            ),
        );
        return key
          ? { id: key.id, tenantId: key.tenantId, name: key.name, scopes: key.scopes }
          : null;
      },
      async create(tenantId, input) {
        const { plaintext, prefix } = generateApiKeyToken();
        const keyHash = hashApiKey(plaintext);
        const now = new Date();
        const key: ApiKeyRecord = {
          id: `key_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
          tenantId,
          name: input.name,
          prefix,
          scopes: input.scopes,
          expiresAt: input.expiresInDays
            ? new Date(now.getTime() + input.expiresInDays * 86_400_000).toISOString()
            : null,
          revokedAt: null,
          createdAt: now.toISOString(),
        };
        store.apiKeys.push(key);
        store.apiKeyHashes.set(key.id, keyHash);
        return { key, plaintextToken: plaintext };
      },
      async revoke(tenantId, keyId) {
        const key = store.apiKeys.find((k) => k.tenantId === tenantId && k.id === keyId);
        if (!key) return false;
        key.revokedAt = new Date().toISOString();
        store.apiKeyHashes.delete(keyId);
        return true;
      },
    },
  };
}
