import { Worker, type Job } from 'bullmq';
import { and, eq, inArray, notInArray } from 'drizzle-orm';
import crypto from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { getDb } from '@/db';
import { assets, newsTickers, renderJobs, usageEvents } from '@/db/schema';
import {
  buildRenderOutputKey,
  buildRenderPosterKey,
  withTenant,
} from '@/db/tenant-scope';
import { validateManifest, type CompositionManifestV1 } from '@/lib/manifest';
import { getRedisConnectionOptions, RENDER_QUEUE_NAME, type RenderQueuePayload } from '@/lib/render/queue';
import { getExportPresetById } from '@/lib/render/presets';
import {
  assertTransitionStage,
  isTerminalStage,
  STAGE_PROGRESS_PCT,
  type RenderStage,
} from '@/lib/render/state-machine';
import {
  downloadTenantObject,
  uploadTenantObject,
} from '@/lib/storage/s3';
import type { NewsTickerRecord } from '@/lib/providers/types';
import { compileFfmpegRenderPlan } from '@/lib/render/ffmpeg-compiler';

const execFileAsync = promisify(execFile);

export interface WorkerJobPayload {
  jobId: string;
  tenantId: string;
  manifest: CompositionManifestV1;
  assetPaths: Record<string, string>;
  assetDurations: Record<string, number>;
  tickerPresets: NewsTickerRecord[];
  outputPath: string;
  posterPath: string;
  videoBitrateMbps?: number;
  audioBitrateKbps?: number;
}

export interface WorkerCallbacks {
  onStageChange: (stage: RenderStage, errorCode?: string) => Promise<void>;
  isCancelled: () => Promise<boolean>;
  prepareInputs?: () => Promise<{
    assetPaths: Record<string, string>;
    assetDurations: Record<string, number>;
    tickerPresets: NewsTickerRecord[];
  }>;
  uploadArtifacts?: () => Promise<void>;
}

function positiveTimeoutMs(): number {
  const seconds = Number(process.env.WORKER_JOB_TIMEOUT_SEC ?? 900);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    throw new Error('WORKER_JOB_TIMEOUT_SEC must be a positive number');
  }
  return seconds * 1000;
}

async function runFfmpeg(
  executable: string,
  args: string[],
  timeoutMs: number,
  isCancelled: () => Promise<boolean>,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(executable, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    let stopReason: 'timeout' | 'cancelled' | null = null;
    let checkingCancellation = false;
    const timeout = setTimeout(() => {
      stopReason = 'timeout';
      child.kill('SIGKILL');
    }, timeoutMs);
    const cancellationPoll = setInterval(async () => {
      if (checkingCancellation) return;
      checkingCancellation = true;
      try {
        if (await isCancelled()) {
          stopReason = 'cancelled';
          child.kill('SIGTERM');
          setTimeout(() => child.kill('SIGKILL'), 2_000).unref();
        }
      } catch (error) {
        stopReason = 'cancelled';
        child.kill('SIGTERM');
        setTimeout(() => child.kill('SIGKILL'), 2_000).unref();
        reject(error);
      } finally {
        checkingCancellation = false;
      }
    }, 500);

    child.stderr?.on('data', (chunk: Buffer) => {
      stderr = `${stderr}${chunk.toString('utf8')}`.slice(-4_000);
    });
    child.once('error', (error) => {
      clearTimeout(timeout);
      clearInterval(cancellationPoll);
      reject(error);
    });
    child.once('close', (code) => {
      clearTimeout(timeout);
      clearInterval(cancellationPoll);
      if (stopReason === 'timeout') {
        reject(new Error('RENDER_TIMEOUT'));
      } else if (stopReason === 'cancelled') {
        reject(new Error('CANCELLED_BY_USER'));
      } else if (code !== 0) {
        reject(new Error(`FFmpeg exited with code ${String(code)}: ${stderr.trim()}`));
      } else {
        resolve();
      }
    });
  });
}

export async function processRenderJob(
  payload: WorkerJobPayload,
  callbacks: WorkerCallbacks,
  options?: { willRetry?: boolean },
): Promise<{
  ok: boolean;
  outputPath?: string;
  posterPath?: string;
  errorCode?: string;
  totalDurationSec?: number;
  requeuedForRetry?: boolean;
}> {
  const ffmpegPath = process.env.FFMPEG_PATH ?? 'ffmpeg';
  const timeoutMs = positiveTimeoutMs();
  let current: RenderStage = 'QUEUED';
  let renderInputs = {
    assetPaths: payload.assetPaths,
    assetDurations: payload.assetDurations,
    tickerPresets: payload.tickerPresets,
  };

  const transition = async (next: RenderStage, errorCode?: string) => {
    if (current === next) return;
    assertTransitionStage(current, next);
    current = next;
    await callbacks.onStageChange(next, errorCode);
  };

  try {
    if (await callbacks.isCancelled()) {
      await transition('FAILED', 'CANCELLED_BY_USER');
      return { ok: false, errorCode: 'CANCELLED_BY_USER' };
    }

    await transition('PROBING');
    if (callbacks.prepareInputs) {
      renderInputs = await callbacks.prepareInputs();
    }
    if (await callbacks.isCancelled()) throw new Error('CANCELLED_BY_USER');
    await transition('NORMALIZING');

    const plan = compileFfmpegRenderPlan({
      manifest: payload.manifest,
      assetPaths: renderInputs.assetPaths,
      assetDurations: renderInputs.assetDurations,
      tickerPresets: renderInputs.tickerPresets,
      outputPath: payload.outputPath,
      posterPath: payload.posterPath,
      videoBitrateMbps: payload.videoBitrateMbps,
      audioBitrateKbps: payload.audioBitrateKbps,
    });

    await transition('COMPOSITING');
    await runFfmpeg(ffmpegPath, plan.ffmpegArgs, timeoutMs, callbacks.isCancelled);
    await runFfmpeg(ffmpegPath, plan.posterArgs, timeoutMs, callbacks.isCancelled);

    if (await callbacks.isCancelled()) throw new Error('CANCELLED_BY_USER');
    await transition('UPLOADING');
    await callbacks.uploadArtifacts?.();
    await transition('COMPLETED');

    return {
      ok: true,
      outputPath: payload.outputPath,
      posterPath: payload.posterPath,
      totalDurationSec: plan.totalDurationSec,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    const errorCode = message === 'CANCELLED_BY_USER'
      ? 'CANCELLED_BY_USER'
      : message === 'RENDER_TIMEOUT'
        ? 'RENDER_TIMEOUT'
        : 'FFMPEG_FAILED';
    const cancelled = errorCode === 'CANCELLED_BY_USER';
    const willRequeue = !cancelled && options?.willRetry === true;
    if (!isTerminalStage(current)) {
      await transition(willRequeue ? 'QUEUED' : 'FAILED', errorCode);
    }
    return { ok: false, errorCode, requeuedForRetry: willRequeue };
  }
}

function getAssetIds(manifest: CompositionManifestV1): string[] {
  return [
    ...Object.values(manifest.slots)
      .filter((slot) => slot !== null && slot !== undefined)
      .map((slot) => slot.assetId),
    ...(manifest.pipFlyer ? [manifest.pipFlyer.assetId] : []),
    ...(manifest.watermark ? [manifest.watermark.assetId] : []),
  ];
}

async function probeDuration(path: string): Promise<number> {
  const ffprobePath = process.env.FFPROBE_PATH ?? 'ffprobe';
  const result = await execFileAsync(
    ffprobePath,
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'json', path],
    { timeout: positiveTimeoutMs() },
  );
  const parsed = JSON.parse(result.stdout) as { format?: { duration?: string } };
  const duration = Number(parsed.format?.duration);
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error(`Unable to probe media duration for ${path}`);
  }
  return duration;
}

async function processQueuedRender(
  queueJob: Job<RenderQueuePayload>,
): Promise<void> {
  const { tenantId, jobId } = queueJob.data;
  const db = getDb();
  const rows = await db
    .select()
    .from(renderJobs)
    .where(and(withTenant(renderJobs.tenantId, tenantId), eq(renderJobs.id, jobId)))
    .limit(1);
  const row = rows[0];
  if (!row || row.stage === 'FAILED' || row.stage === 'COMPLETED') return;

  const manifest = validateManifest(row.manifestSnapshotJson);
  const preset = getExportPresetById(row.preset);
  if (!preset) throw new Error(`Unknown render preset: ${row.preset}`);
  const outputKey = buildRenderOutputKey(tenantId, jobId, manifest.output.format);
  const posterKey = buildRenderPosterKey(tenantId, jobId);
  const workingDirectory = await mkdtemp(join(tmpdir(), 'ave-render-'));
  const assetPaths: Record<string, string> = {};
  const assetDurations: Record<string, number> = {};
  let currentStage = row.stage as RenderStage;

  const isCancelled = async () => {
    const current = await db
      .select({ stage: renderJobs.stage, errorCode: renderJobs.errorCode })
      .from(renderJobs)
      .where(and(withTenant(renderJobs.tenantId, tenantId), eq(renderJobs.id, jobId)))
      .limit(1);
    return current[0]?.stage === 'FAILED' && current[0]?.errorCode === 'CANCELLED_BY_USER';
  };

  const updateStage = async (stage: RenderStage, errorCode?: string) => {
    const current = await db
      .select({ stage: renderJobs.stage, errorCode: renderJobs.errorCode })
      .from(renderJobs)
      .where(and(withTenant(renderJobs.tenantId, tenantId), eq(renderJobs.id, jobId)))
      .limit(1);
    const currentRow = current[0];
    if (!currentRow) throw new Error('RENDER_JOB_NOT_FOUND');
    if (currentRow.stage === 'FAILED' && currentRow.errorCode === 'CANCELLED_BY_USER') return;
    if (currentRow.stage === 'FAILED' || currentRow.stage === 'COMPLETED') {
      throw new Error('RENDER_STATE_CHANGED');
    }
    assertTransitionStage(currentRow.stage as RenderStage, stage);

    const updated = await db
      .update(renderJobs)
      .set({
        stage,
        progressPct: STAGE_PROGRESS_PCT[stage],
        errorCode: errorCode ?? null,
        errorMessage: errorCode ?? null,
        updatedAt: new Date(),
        ...(stage === 'COMPLETED' ? { completedAt: new Date() } : {}),
      })
      .where(
        and(
          withTenant(renderJobs.tenantId, tenantId),
          eq(renderJobs.id, jobId),
          eq(renderJobs.stage, currentRow.stage),
          notInArray(renderJobs.stage, ['COMPLETED', 'FAILED']),
        ),
      )
      .returning({ id: renderJobs.id });
    if (updated.length === 0) throw new Error('RENDER_STATE_CHANGED');
    currentStage = stage;
  };

  const extensionFor = (filename: string) => {
    const extension = extname(filename);
    return /^\.[a-zA-Z0-9]{1,10}$/.test(extension) ? extension : '.bin';
  };

  const videoPath = join(workingDirectory, 'output.' + manifest.output.format);
  const posterPath = join(workingDirectory, 'poster.jpg');
  const renderPayload: WorkerJobPayload = {
    jobId,
    tenantId,
    manifest,
    assetPaths,
    assetDurations,
    tickerPresets: [],
    outputPath: videoPath,
    posterPath,
    videoBitrateMbps: preset.videoBitrateMbps,
    audioBitrateKbps: preset.audioBitrateKbps,
  };

  const maxAttempts = queueJob.opts.attempts ?? 1;
  const willRetry = queueJob.attemptsMade + 1 < maxAttempts;

  try {
    const result = await processRenderJob(renderPayload, {
      onStageChange: async (stage, errorCode) => {
        if (stage === 'FAILED' && (await isCancelled())) return;
        await updateStage(stage, errorCode);
        await queueJob.updateProgress(STAGE_PROGRESS_PCT[stage]);
      },
      isCancelled,
      prepareInputs: async () => {
        const assetIds = [...new Set(getAssetIds(manifest))];
        const foundAssets = await db
          .select({
            id: assets.id,
            filename: assets.filename,
            contentType: assets.contentType,
            storageKey: assets.storageKey,
          })
          .from(assets)
          .where(and(withTenant(assets.tenantId, tenantId), inArray(assets.id, assetIds)));
        const byId = new Map(foundAssets.map((asset) => [asset.id, asset]));
        if (assetIds.some((id) => !byId.has(id))) {
          throw new Error('RENDER_ASSET_NOT_FOUND');
        }

        for (const [index, assetId] of assetIds.entries()) {
          const asset = byId.get(assetId)!;
          const localPath = join(
            workingDirectory,
            `asset-${index}${extensionFor(asset.filename)}`,
          );
          await downloadTenantObject(tenantId, asset.storageKey, localPath);
          assetPaths[assetId] = localPath;
        }

        const videoAssets = foundAssets.filter((asset) => asset.contentType.startsWith('video/'));
        for (const asset of videoAssets) {
          const duration = await probeDuration(assetPaths[asset.id]);
          assetDurations[asset.id] = duration;
          await db
            .update(assets)
            .set({ durationSec: duration, updatedAt: new Date() })
            .where(and(withTenant(assets.tenantId, tenantId), eq(assets.id, asset.id)));
        }

        const tickerIds = [...new Set(manifest.tickers.map((ticker) => ticker.tickerId))];
        const tickers = tickerIds.length
          ? await db
              .select()
              .from(newsTickers)
              .where(and(withTenant(newsTickers.tenantId, tenantId), inArray(newsTickers.id, tickerIds)))
          : [];
        return {
          assetPaths,
          assetDurations,
          tickerPresets: tickers.map((ticker) => ({
            id: ticker.id,
            tenantId: ticker.tenantId,
            name: ticker.name,
            itemsJson: ticker.itemsJson,
            speedPxPerSec: ticker.speedPxPerSec,
            position: ticker.position,
            heightPx: ticker.heightPx,
            bgColor: ticker.bgColor,
            textColor: ticker.textColor,
            accentColor: ticker.accentColor,
            separator: ticker.separator,
            loopCount: ticker.loopCount,
          })),
        };
      },
      uploadArtifacts: async () => {
        if (await isCancelled()) throw new Error('CANCELLED_BY_USER');
        await uploadTenantObject(tenantId, outputKey, videoPath, manifest.output.format === 'webm' ? 'video/webm' : 'video/mp4');
        if (await isCancelled()) throw new Error('CANCELLED_BY_USER');
        await uploadTenantObject(tenantId, posterKey, posterPath, 'image/jpeg');
        const updated = await db
          .update(renderJobs)
          .set({ outputKey, posterKey, updatedAt: new Date() })
          .where(
            and(
              withTenant(renderJobs.tenantId, tenantId),
              eq(renderJobs.id, jobId),
              eq(renderJobs.stage, 'UPLOADING'),
            ),
          )
          .returning({ id: renderJobs.id });
        if (updated.length === 0) throw new Error('RENDER_STATE_CHANGED');
      },
    }, { willRetry });

    if (!result.ok) {
      // If result.requeuedForRetry is true, processRenderJob already reset
      // the DB stage back to QUEUED (see state-machine.ts). Rethrowing here
      // either way lets BullMQ count this attempt as failed and apply its
      // configured exponential backoff before the next attempt runs.
      throw new Error(result.errorCode ?? 'FFMPEG_FAILED');
    }

    if (typeof result.totalDurationSec === 'number' && result.totalDurationSec > 0) {
      await db.insert(usageEvents).values({
        id: `usage_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
        tenantId,
        eventType: 'render_completed',
        quantity: result.totalDurationSec / 60,
        unit: 'minutes',
        metadataJson: { jobId, preset: row.preset },
      });
    }
  } catch (error) {
    if (!isTerminalStage(currentStage)) {
      const message = error instanceof Error ? error.message : 'RENDER_FAILED';
      const errorCode = message === 'CANCELLED_BY_USER'
        ? 'CANCELLED_BY_USER'
        : message === 'RENDER_TIMEOUT'
          ? 'RENDER_TIMEOUT'
          : 'RENDER_FAILED';
      const cancelled = errorCode === 'CANCELLED_BY_USER';
      // Note: this BullMQ version has no Job#discard()/UnrecoverableError
      // escape hatch, so a cancelled job may still consume its remaining
      // configured attempts. Each retry is a cheap no-op though: the guard
      // at the top of this function returns immediately once the DB stage
      // is FAILED with CANCELLED_BY_USER, so no extra render work happens.
      try {
        await updateStage(cancelled || !willRetry ? 'FAILED' : 'QUEUED', errorCode);
      } catch (updateError) {
        if (!(await isCancelled())) throw updateError;
      }
    }
    throw error;
  } finally {
    await rm(workingDirectory, { recursive: true, force: true });
  }
}

export function startRenderWorker(): Worker<RenderQueuePayload> {
  const concurrency = Number(process.env.WORKER_CONCURRENCY ?? 1);
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new Error('WORKER_CONCURRENCY must be a positive integer');
  }
  const worker = new Worker<RenderQueuePayload>(
    RENDER_QUEUE_NAME,
    processQueuedRender,
    { connection: getRedisConnectionOptions(), concurrency },
  );
  worker.on('failed', (queueJob, error) => {
    if (!queueJob) return;
    const maxAttempts = queueJob.opts.attempts ?? 1;
    const exhausted = queueJob.attemptsMade >= maxAttempts;
    console.error(
      `Render job ${queueJob.id} failed (attempt ${String(queueJob.attemptsMade)}/${String(maxAttempts)})`,
      error,
    );
    if (!exhausted) {
      // A retry with backoff is still pending; processQueuedRender already
      // reset the DB stage to QUEUED for this case. Don't overwrite it here.
      return;
    }
    void getDb()
      .update(renderJobs)
      .set({
        stage: 'FAILED',
        progressPct: STAGE_PROGRESS_PCT.FAILED,
        errorCode: 'WORKER_FAILED',
        errorMessage: error.message,
        updatedAt: new Date(),
      })
      .where(
        and(
          withTenant(renderJobs.tenantId, queueJob.data.tenantId),
          eq(renderJobs.id, queueJob.data.jobId),
          notInArray(renderJobs.stage, ['COMPLETED', 'FAILED']),
        ),
      )
      .catch((updateError: unknown) => {
        console.error(`Could not mark render job ${queueJob.id} failed`, updateError);
      });
  });
  worker.on('error', (error) => {
    console.error('Render worker error', error);
  });
  return worker;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const worker = startRenderWorker();
  console.info(`Render worker listening on ${RENDER_QUEUE_NAME}`);
  const shutdown = async () => {
    await worker.close();
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());
}
