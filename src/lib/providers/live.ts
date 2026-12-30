import crypto from 'node:crypto';
import { and, eq, gte, notInArray } from 'drizzle-orm';
import { getDb } from '@/db';
import {
  apiKeys,
  assets,
  brandKits,
  driveSyncLinks,
  newsTickers,
  projects,
  renderJobs,
  tenants,
  usageEvents,
} from '@/db/schema';
import { generateApiKeyToken, hashApiKey } from '@/lib/auth/api-keys';
import {
  assertAllOwnedByTenant,
  assertOwnedByTenant,
  buildAssetStorageKey,
  buildWaveformStorageKey,
  withTenant,
} from '@/db/tenant-scope';
import { assertActiveJobCapAvailable, assertMonthlyMinutesAvailable } from '@/lib/render/quota';
import { decryptToken } from '@/lib/auth/crypto';
import { getServerSession } from '@/lib/auth/session';
import {
  ensureDriveAppFolder,
  isDriveTokenExpired,
  uploadJsonToDriveFolder,
} from '@/lib/drive/client';
import { validateManifest } from '@/lib/manifest';
import { buildWaveformExtractionJob, createPresignedPutUrl } from '@/lib/storage/s3';
import {
  getRenderQueue,
  RenderQueueUnavailableError,
} from '@/lib/render/queue';
import { isVideoContentType } from '@/lib/uploads';
import type { DataProviders } from './types';
import { STAGE_PROGRESS_PCT } from '@/lib/render/state-machine';

export function createLiveProviders(): DataProviders {
  return {
    mode: 'live',
    auth: {
      async getSession() {
        return getServerSession();
      },
    },
    tenants: {
      async getById(tenantId) {
        const db = getDb();
        const rows = await db
          .select({
            id: tenants.id,
            name: tenants.name,
            slug: tenants.slug,
            planTier: tenants.planTier,
            quotaRenderMinutes: tenants.quotaRenderMinutes,
            retentionDays: tenants.retentionDays,
          })
          .from(tenants)
          .where(eq(tenants.id, tenantId))
          .limit(1);
        return rows[0] ?? null;
      },
    },
    assets: {
      async listByTenant(tenantId, kind) {
        const db = getDb();
        const predicate = kind
          ? and(withTenant(assets.tenantId, tenantId), eq(assets.kind, kind))
          : withTenant(assets.tenantId, tenantId);
        const rows = await db
          .select({
            id: assets.id,
            tenantId: assets.tenantId,
            kind: assets.kind,
            filename: assets.filename,
            contentType: assets.contentType,
            sizeBytes: assets.sizeBytes,
            storageKey: assets.storageKey,
            waveformKey: assets.waveformKey,
            durationSec: assets.durationSec,
            fps: assets.fps,
            width: assets.width,
            height: assets.height,
            audioChannels: assets.audioChannels,
            status: assets.status,
          })
          .from(assets)
          .where(predicate);
        return assertAllOwnedByTenant(rows, tenantId, 'assets.listByTenant');
      },
      async createPresignedUpload(tenantId, input) {
        const db = getDb();
        const assetId = `asset_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
        const storageKey = buildAssetStorageKey(tenantId, assetId, input.filename);
        const uploadUrl = await createPresignedPutUrl({
          tenantId,
          storageKey,
          contentType: input.contentType,
          sizeBytes: input.sizeBytes,
        });

        await db.insert(assets).values({
          id: assetId,
          tenantId,
          kind: input.kind,
          filename: input.filename,
          contentType: input.contentType,
          sizeBytes: input.sizeBytes,
          storageKey,
          status: 'pending_upload',
        });

        return {
          assetId,
          uploadUrl,
          storageKey,
          directUploadSkipped: false,
        };
      },
      async completeUpload(tenantId, assetId) {
        const db = getDb();
        const existing = await db
          .select()
          .from(assets)
          .where(and(withTenant(assets.tenantId, tenantId), eq(assets.id, assetId)))
          .limit(1);
        const row = existing[0];
        if (!row) return null;

        const isVideo = isVideoContentType(row.contentType);
        const waveformKey = isVideo ? buildWaveformStorageKey(tenantId, assetId) : null;

        if (isVideo && waveformKey) {
          // Prepares structured hook payload for Phase 4 Redis/FFmpeg probe worker.
          buildWaveformExtractionJob({
            tenantId,
            assetId,
            storageKey: row.storageKey,
            waveformKey,
          });
        }

        const updated = await db
          .update(assets)
          .set({
            status: isVideo ? 'uploaded' : 'ready',
            waveformKey,
            updatedAt: new Date(),
          })
          .where(and(withTenant(assets.tenantId, tenantId), eq(assets.id, assetId)))
          .returning();

        const record = updated[0];
        return {
          asset: {
            id: record.id,
            tenantId: record.tenantId,
            kind: record.kind,
            filename: record.filename,
            contentType: record.contentType,
            sizeBytes: record.sizeBytes,
            storageKey: record.storageKey,
            waveformKey: record.waveformKey,
            durationSec: record.durationSec,
            fps: record.fps,
            width: record.width,
            height: record.height,
            audioChannels: record.audioChannels,
            status: record.status,
          },
          waveformQueued: isVideo,
          waveformPeaks: null,
        };
      },
      async deleteById(tenantId, assetId) {
        const db = getDb();
        const deleted = await db
          .delete(assets)
          .where(and(withTenant(assets.tenantId, tenantId), eq(assets.id, assetId)))
          .returning({ id: assets.id });
        return deleted.length > 0;
      },
    },
    brandKits: {
      async listByTenant(tenantId) {
        const db = getDb();
        const rows = await db
          .select({
            id: brandKits.id,
            tenantId: brandKits.tenantId,
            name: brandKits.name,
            isDefault: brandKits.isDefault,
            introAssetId: brandKits.introAssetId,
            outroAssetId: brandKits.outroAssetId,
            watermarkAssetId: brandKits.watermarkAssetId,
            watermarkConfigJson: brandKits.watermarkConfigJson,
            attributionJson: brandKits.attributionJson,
          })
          .from(brandKits)
          .where(withTenant(brandKits.tenantId, tenantId));
        return assertAllOwnedByTenant(rows, tenantId, 'brandKits.listByTenant');
      },
      async upsert(tenantId, input) {
        const db = getDb();
        const id = input.id ?? `brandkit_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;

        const rows = await db
          .insert(brandKits)
          .values({
            id,
            tenantId,
            name: input.name,
            isDefault: input.isDefault,
            introAssetId: input.introAssetId ?? null,
            outroAssetId: input.outroAssetId ?? null,
            watermarkAssetId: input.watermarkAssetId ?? null,
            watermarkConfigJson: input.watermarkConfigJson ?? null,
            attributionJson: input.attributionJson ?? null,
          })
          .onConflictDoUpdate({
            target: brandKits.id,
            set: {
              name: input.name,
              isDefault: input.isDefault,
              introAssetId: input.introAssetId ?? null,
              outroAssetId: input.outroAssetId ?? null,
              watermarkAssetId: input.watermarkAssetId ?? null,
              watermarkConfigJson: input.watermarkConfigJson ?? null,
              attributionJson: input.attributionJson ?? null,
              updatedAt: new Date(),
            },
            where: withTenant(brandKits.tenantId, tenantId),
          })
          .returning({
            id: brandKits.id,
            tenantId: brandKits.tenantId,
            name: brandKits.name,
            isDefault: brandKits.isDefault,
            introAssetId: brandKits.introAssetId,
            outroAssetId: brandKits.outroAssetId,
            watermarkAssetId: brandKits.watermarkAssetId,
            watermarkConfigJson: brandKits.watermarkConfigJson,
            attributionJson: brandKits.attributionJson,
          });

        return rows[0];
      },
    },
    tickers: {
      async listByTenant(tenantId) {
        const db = getDb();
        const rows = await db
          .select({
            id: newsTickers.id,
            tenantId: newsTickers.tenantId,
            name: newsTickers.name,
            itemsJson: newsTickers.itemsJson,
            speedPxPerSec: newsTickers.speedPxPerSec,
            position: newsTickers.position,
            heightPx: newsTickers.heightPx,
            bgColor: newsTickers.bgColor,
            textColor: newsTickers.textColor,
            accentColor: newsTickers.accentColor,
            separator: newsTickers.separator,
            loopCount: newsTickers.loopCount,
          })
          .from(newsTickers)
          .where(withTenant(newsTickers.tenantId, tenantId));
        return assertAllOwnedByTenant(rows, tenantId, 'tickers.listByTenant');
      },
      async create(tenantId, input) {
        const db = getDb();
        const id = `ticker_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
        const rows = await db
          .insert(newsTickers)
          .values({
            id,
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
          })
          .returning();
        const r = rows[0];
        return {
          id: r.id,
          tenantId: r.tenantId,
          name: r.name,
          itemsJson: r.itemsJson,
          speedPxPerSec: r.speedPxPerSec,
          position: r.position,
          heightPx: r.heightPx,
          bgColor: r.bgColor,
          textColor: r.textColor,
          accentColor: r.accentColor,
          separator: r.separator,
          loopCount: r.loopCount,
        };
      },
      async update(tenantId, tickerId, input) {
        const db = getDb();
        const rows = await db
          .update(newsTickers)
          .set({
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.items !== undefined ? { itemsJson: input.items } : {}),
            ...(input.speedPxPerSec !== undefined ? { speedPxPerSec: input.speedPxPerSec } : {}),
            ...(input.position !== undefined ? { position: input.position } : {}),
            ...(input.heightPx !== undefined ? { heightPx: input.heightPx } : {}),
            ...(input.bgColor !== undefined ? { bgColor: input.bgColor } : {}),
            ...(input.textColor !== undefined ? { textColor: input.textColor } : {}),
            ...(input.accentColor !== undefined ? { accentColor: input.accentColor } : {}),
            ...(input.separator !== undefined ? { separator: input.separator } : {}),
            ...(input.loopCount !== undefined ? { loopCount: input.loopCount } : {}),
            updatedAt: new Date(),
          })
          .where(and(withTenant(newsTickers.tenantId, tenantId), eq(newsTickers.id, tickerId)))
          .returning();
        const r = rows[0];
        if (!r) return null;
        return {
          id: r.id,
          tenantId: r.tenantId,
          name: r.name,
          itemsJson: r.itemsJson,
          speedPxPerSec: r.speedPxPerSec,
          position: r.position,
          heightPx: r.heightPx,
          bgColor: r.bgColor,
          textColor: r.textColor,
          accentColor: r.accentColor,
          separator: r.separator,
          loopCount: r.loopCount,
        };
      },
      async deleteById(tenantId, tickerId) {
        const db = getDb();
        const deleted = await db
          .delete(newsTickers)
          .where(and(withTenant(newsTickers.tenantId, tenantId), eq(newsTickers.id, tickerId)))
          .returning({ id: newsTickers.id });
        return deleted.length > 0;
      },
    },
    drive: {
      async getStatus(tenantId, userId) {
        const db = getDb();
        const rows = await db
          .select()
          .from(driveSyncLinks)
          .where(
            and(withTenant(driveSyncLinks.tenantId, tenantId), eq(driveSyncLinks.userId, userId)),
          )
          .limit(1);
        const link = rows[0];
        if (!link || link.status === 'disconnected') {
          return {
            connected: false,
            folderId: null,
            lastSyncedAt: null,
            tokenExpired: false,
          };
        }
        const expired = link.status === 'token_expired' || isDriveTokenExpired(link.tokenExpiresAt);
        return {
          connected: true,
          folderId: link.folderId,
          lastSyncedAt: link.lastSyncedAt?.toISOString() ?? null,
          tokenExpired: expired,
        };
      },
      async syncWorkspace(tenantId, userId) {
        const db = getDb();
        const rows = await db
          .select()
          .from(driveSyncLinks)
          .where(
            and(withTenant(driveSyncLinks.tenantId, tenantId), eq(driveSyncLinks.userId, userId)),
          )
          .limit(1);
        const link = rows[0];
        if (!link || link.status === 'disconnected') {
          return {
            connected: false,
            folderId: null,
            lastSyncedAt: null,
            tokenExpired: false,
            errorCode: 'DRIVE_NOT_CONNECTED',
          };
        }
        if (link.status === 'token_expired' || isDriveTokenExpired(link.tokenExpiresAt)) {
          return {
            connected: true,
            folderId: link.folderId,
            lastSyncedAt: link.lastSyncedAt?.toISOString() ?? null,
            tokenExpired: true,
            errorCode: 'DRIVE_TOKEN_EXPIRED',
          };
        }

        try {
          const accessToken = decryptToken(link.encryptedAccessToken);
          const folderId = await ensureDriveAppFolder(accessToken, link.folderId);
          const tenantTickers = await db
            .select()
            .from(newsTickers)
            .where(withTenant(newsTickers.tenantId, tenantId));
          const tenantBrandKits = await db
            .select()
            .from(brandKits)
            .where(withTenant(brandKits.tenantId, tenantId));

          await uploadJsonToDriveFolder(accessToken, folderId, 'tickers.json', tenantTickers);
          await uploadJsonToDriveFolder(
            accessToken,
            folderId,
            'brand-vault.json',
            tenantBrandKits,
          );

          const now = new Date();
          await db
            .update(driveSyncLinks)
            .set({ folderId, lastSyncedAt: now, status: 'connected', updatedAt: now })
            .where(
              and(withTenant(driveSyncLinks.tenantId, tenantId), eq(driveSyncLinks.userId, userId)),
            );

          return {
            connected: true,
            folderId,
            lastSyncedAt: now.toISOString(),
            tokenExpired: false,
            syncedFiles: ['tickers.json', 'brand-vault.json'],
          };
        } catch (err) {
          const code =
            (err as { code?: string })?.code === 'DRIVE_TOKEN_EXPIRED'
              ? 'DRIVE_TOKEN_EXPIRED'
              : 'DRIVE_SYNC_FAILED';
          if (code === 'DRIVE_TOKEN_EXPIRED') {
            await db
              .update(driveSyncLinks)
              .set({ status: 'token_expired', updatedAt: new Date() })
              .where(
                and(
                  withTenant(driveSyncLinks.tenantId, tenantId),
                  eq(driveSyncLinks.userId, userId),
                ),
              );
          }
          return {
            connected: true,
            folderId: link.folderId,
            lastSyncedAt: link.lastSyncedAt?.toISOString() ?? null,
            tokenExpired: code === 'DRIVE_TOKEN_EXPIRED',
            errorCode: code,
          };
        }
      },
      async disconnect(tenantId, userId) {
        const db = getDb();
        await db
          .update(driveSyncLinks)
          .set({ status: 'disconnected', updatedAt: new Date() })
          .where(
            and(withTenant(driveSyncLinks.tenantId, tenantId), eq(driveSyncLinks.userId, userId)),
          );
        return true;
      },
    },
    projects: {
      async getById(tenantId, projectId) {
        const db = getDb();
        const rows = await db
          .select()
          .from(projects)
          .where(and(withTenant(projects.tenantId, tenantId), eq(projects.id, projectId)))
          .limit(1);
        const row = assertOwnedByTenant(rows[0] ?? null, tenantId, 'projects.getById');
        if (!row) return null;
        return {
          id: row.id,
          tenantId: row.tenantId,
          name: row.name,
          activeManifestJson: validateManifest(row.activeManifestJson),
          autosavedAt: row.autosavedAt,
        };
      },
      async saveManifest(tenantId, projectId, manifest) {
        const db = getDb();
        const validated = validateManifest({ ...manifest, tenantId });
        const now = new Date();
        const rows = await db
          .update(projects)
          .set({
            activeManifestJson: validated as unknown as Record<string, unknown>,
            autosavedAt: now,
            updatedAt: now,
          })
          .where(and(withTenant(projects.tenantId, tenantId), eq(projects.id, projectId)))
          .returning();
        const row = rows[0];
        if (!row) return null;
        return {
          id: row.id,
          tenantId: row.tenantId,
          name: row.name,
          activeManifestJson: validated,
          autosavedAt: row.autosavedAt,
        };
      },
    },
    renders: {
      async listByProject(tenantId, projectId) {
        const db = getDb();
        const rows = await db
          .select({
            id: renderJobs.id,
            tenantId: renderJobs.tenantId,
            projectId: renderJobs.projectId,
            idempotencyKey: renderJobs.idempotencyKey,
            stage: renderJobs.stage,
            progressPct: renderJobs.progressPct,
            outputKey: renderJobs.outputKey,
            posterKey: renderJobs.posterKey,
            errorCode: renderJobs.errorCode,
          })
          .from(renderJobs)
          .where(and(withTenant(renderJobs.tenantId, tenantId), eq(renderJobs.projectId, projectId)));
        return assertAllOwnedByTenant(rows, tenantId, 'renders.listByProject');
      },
      async getById(tenantId, jobId) {
        const db = getDb();
        const rows = await db
          .select({
            id: renderJobs.id,
            tenantId: renderJobs.tenantId,
            projectId: renderJobs.projectId,
            idempotencyKey: renderJobs.idempotencyKey,
            stage: renderJobs.stage,
            progressPct: renderJobs.progressPct,
            outputKey: renderJobs.outputKey,
            posterKey: renderJobs.posterKey,
            errorCode: renderJobs.errorCode,
          })
          .from(renderJobs)
          .where(and(withTenant(renderJobs.tenantId, tenantId), eq(renderJobs.id, jobId)))
          .limit(1);
        return assertOwnedByTenant(rows[0] ?? null, tenantId, 'renders.getById');
      },
      async enqueue(tenantId, input) {
        const db = getDb();
        const project = await db
          .select({ id: projects.id })
          .from(projects)
          .where(and(withTenant(projects.tenantId, tenantId), eq(projects.id, input.projectId)))
          .limit(1);
        if (!project[0]) throw new Error('PROJECT_NOT_FOUND');

        const existing = await db
          .select()
          .from(renderJobs)
          .where(
            and(
              withTenant(renderJobs.tenantId, tenantId),
              eq(renderJobs.idempotencyKey, input.idempotencyKey),
            ),
          )
          .limit(1);
        if (existing[0]) return { job: existing[0], deduplicated: true };

        const tenantRow = await db
          .select({ quotaRenderMinutes: tenants.quotaRenderMinutes })
          .from(tenants)
          .where(eq(tenants.id, tenantId))
          .limit(1);
        const activeJobs = await db
          .select({ stage: renderJobs.stage })
          .from(renderJobs)
          .where(
            and(
              withTenant(renderJobs.tenantId, tenantId),
              notInArray(renderJobs.stage, ['COMPLETED', 'FAILED']),
            ),
          );
        assertActiveJobCapAvailable(activeJobs.map((j) => j.stage));

        if (tenantRow[0]) {
          const monthStart = new Date();
          monthStart.setUTCDate(1);
          monthStart.setUTCHours(0, 0, 0, 0);
          const usage = await db
            .select({ quantity: usageEvents.quantity })
            .from(usageEvents)
            .where(
              and(
                withTenant(usageEvents.tenantId, tenantId),
                eq(usageEvents.eventType, 'render_completed'),
                gte(usageEvents.createdAt, monthStart),
              ),
            );
          const usedMinutes = usage.reduce((sum, row) => sum + row.quantity, 0);
          assertMonthlyMinutesAvailable(usedMinutes, tenantRow[0].quotaRenderMinutes);
        }

        const jobId = `job_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
        const validated = validateManifest({ ...input.manifest, tenantId });
        const inserted = await db
          .insert(renderJobs)
          .values({
            id: jobId,
            tenantId,
            projectId: input.projectId,
            idempotencyKey: input.idempotencyKey,
            manifestSnapshotJson: validated as unknown as Record<string, unknown>,
            preset: input.preset,
            stage: 'QUEUED',
            progressPct: STAGE_PROGRESS_PCT.QUEUED,
          })
          .onConflictDoNothing({
            target: [renderJobs.tenantId, renderJobs.idempotencyKey],
          })
          .returning({
            id: renderJobs.id,
            tenantId: renderJobs.tenantId,
            projectId: renderJobs.projectId,
            idempotencyKey: renderJobs.idempotencyKey,
            stage: renderJobs.stage,
            progressPct: renderJobs.progressPct,
            outputKey: renderJobs.outputKey,
            posterKey: renderJobs.posterKey,
            errorCode: renderJobs.errorCode,
          });
        if (!inserted[0]) {
          const raced = await db
            .select()
            .from(renderJobs)
            .where(
              and(
                withTenant(renderJobs.tenantId, tenantId),
                eq(renderJobs.idempotencyKey, input.idempotencyKey),
              ),
            )
            .limit(1);
          if (!raced[0]) throw new Error('IDEMPOTENCY_LOOKUP_FAILED');
          return { job: raced[0], deduplicated: true };
        }

        try {
          await getRenderQueue().add(
            'render',
            { tenantId, jobId },
            { jobId },
          );
        } catch (error) {
          await db
            .update(renderJobs)
            .set({
              stage: 'FAILED',
              progressPct: STAGE_PROGRESS_PCT.FAILED,
              errorCode: 'QUEUE_ENQUEUE_FAILED',
              errorMessage: error instanceof Error ? error.message : 'Redis queue unavailable',
              updatedAt: new Date(),
            })
            .where(and(withTenant(renderJobs.tenantId, tenantId), eq(renderJobs.id, jobId)));
          throw new RenderQueueUnavailableError({
            cause: error instanceof Error ? error : undefined,
          });
        }
        return { job: inserted[0], deduplicated: false };
      },
      async cancel(tenantId, jobId) {
        const db = getDb();
        const existing = await db
          .select({ stage: renderJobs.stage })
          .from(renderJobs)
          .where(and(withTenant(renderJobs.tenantId, tenantId), eq(renderJobs.id, jobId)))
          .limit(1);
        if (!existing[0]) return null;
        if (existing[0].stage === 'COMPLETED' || existing[0].stage === 'FAILED') {
          const terminal = await db
            .select({
              id: renderJobs.id,
              tenantId: renderJobs.tenantId,
              projectId: renderJobs.projectId,
              idempotencyKey: renderJobs.idempotencyKey,
              stage: renderJobs.stage,
              progressPct: renderJobs.progressPct,
              outputKey: renderJobs.outputKey,
              posterKey: renderJobs.posterKey,
              errorCode: renderJobs.errorCode,
            })
            .from(renderJobs)
            .where(and(withTenant(renderJobs.tenantId, tenantId), eq(renderJobs.id, jobId)))
            .limit(1);
          return terminal[0] ?? null;
        }

        const queuedJob = await getRenderQueue().getJob(jobId);
        if (queuedJob) {
          const queueState = await queuedJob.getState();
          if (
            queueState === 'waiting' ||
            queueState === 'delayed' ||
            queueState === 'waiting-children'
          ) {
            try {
              await queuedJob.remove();
            } catch (error) {
              const stateAfterRace = await queuedJob.getState();
              if (stateAfterRace !== 'active') throw error;
            }
          }
        }
        const rows = await db
          .update(renderJobs)
          .set({
            stage: 'FAILED',
            progressPct: 0,
            errorCode: 'CANCELLED_BY_USER',
            errorMessage: 'Cancelled by user',
            updatedAt: new Date(),
          })
          .where(
            and(
              withTenant(renderJobs.tenantId, tenantId),
              eq(renderJobs.id, jobId),
              eq(renderJobs.stage, existing[0].stage),
              notInArray(renderJobs.stage, ['COMPLETED', 'FAILED']),
            ),
          )
          .returning({
            id: renderJobs.id,
            tenantId: renderJobs.tenantId,
            projectId: renderJobs.projectId,
            idempotencyKey: renderJobs.idempotencyKey,
            stage: renderJobs.stage,
            progressPct: renderJobs.progressPct,
            outputKey: renderJobs.outputKey,
            posterKey: renderJobs.posterKey,
            errorCode: renderJobs.errorCode,
          });
        if (rows[0]) return rows[0];
        const raced = await db
          .select({
            id: renderJobs.id,
            tenantId: renderJobs.tenantId,
            projectId: renderJobs.projectId,
            idempotencyKey: renderJobs.idempotencyKey,
            stage: renderJobs.stage,
            progressPct: renderJobs.progressPct,
            outputKey: renderJobs.outputKey,
            posterKey: renderJobs.posterKey,
            errorCode: renderJobs.errorCode,
          })
          .from(renderJobs)
          .where(and(withTenant(renderJobs.tenantId, tenantId), eq(renderJobs.id, jobId)))
          .limit(1);
        return raced[0] ?? null;
      },
    },
    apiKeys: {
      async listByTenant(tenantId) {
        const db = getDb();
        const rows = await db
          .select({
            id: apiKeys.id,
            tenantId: apiKeys.tenantId,
            name: apiKeys.name,
            prefix: apiKeys.prefix,
            scopes: apiKeys.scopes,
            expiresAt: apiKeys.expiresAt,
            revokedAt: apiKeys.revokedAt,
            createdAt: apiKeys.createdAt,
          })
          .from(apiKeys)
          .where(withTenant(apiKeys.tenantId, tenantId));
        return rows
          .filter((r) => !r.revokedAt)
          .map((r) => ({
            id: r.id,
            tenantId: r.tenantId,
            name: r.name,
            prefix: r.prefix,
            scopes: r.scopes,
            expiresAt: r.expiresAt?.toISOString() ?? null,
            revokedAt: r.revokedAt?.toISOString() ?? null,
            createdAt: r.createdAt.toISOString(),
          }));
      },
      async authenticate(plaintextToken) {
        if (!plaintextToken.startsWith('ave_')) return null;
        const db = getDb();
        const keyHash = hashApiKey(plaintextToken);
        const rows = await db
          .select({
            id: apiKeys.id,
            tenantId: apiKeys.tenantId,
            name: apiKeys.name,
            scopes: apiKeys.scopes,
            expiresAt: apiKeys.expiresAt,
            revokedAt: apiKeys.revokedAt,
          })
          .from(apiKeys)
          .where(eq(apiKeys.keyHash, keyHash))
          .limit(1);
        const key = rows[0];
        if (!key || key.revokedAt || (key.expiresAt && key.expiresAt.getTime() <= Date.now())) {
          return null;
        }
        await db
          .update(apiKeys)
          .set({ lastUsedAt: new Date() })
          .where(and(withTenant(apiKeys.tenantId, key.tenantId), eq(apiKeys.id, key.id)));
        return { id: key.id, tenantId: key.tenantId, name: key.name, scopes: key.scopes };
      },
      async create(tenantId, input) {
        const db = getDb();
        const { plaintext, prefix } = generateApiKeyToken();
        const keyHash = hashApiKey(plaintext);
        const id = `key_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
        const expiresAt = input.expiresInDays
          ? new Date(Date.now() + input.expiresInDays * 86_400_000)
          : null;
        const rows = await db
          .insert(apiKeys)
          .values({
            id,
            tenantId,
            name: input.name,
            prefix,
            keyHash,
            scopes: input.scopes,
            expiresAt,
          })
          .returning();
        const r = rows[0];
        return {
          key: {
            id: r.id,
            tenantId: r.tenantId,
            name: r.name,
            prefix: r.prefix,
            scopes: r.scopes,
            expiresAt: r.expiresAt?.toISOString() ?? null,
            revokedAt: r.revokedAt?.toISOString() ?? null,
            createdAt: r.createdAt.toISOString(),
          },
          plaintextToken: plaintext,
        };
      },
      async revoke(tenantId, keyId) {
        const db = getDb();
        const rows = await db
          .update(apiKeys)
          .set({ revokedAt: new Date() })
          .where(and(withTenant(apiKeys.tenantId, tenantId), eq(apiKeys.id, keyId)))
          .returning({ id: apiKeys.id });
        return rows.length > 0;
      },
    },
  };
}
