import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { CompositionManifestV1 } from '@/lib/manifest';
import type { NewsTickerRecord } from '@/lib/providers/types';
import { compileFfmpegRenderPlan } from '@/lib/render/ffmpeg-compiler';
import {
  assertTransitionStage,
  isTerminalStage,
  type RenderStage,
} from '@/lib/render/state-machine';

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
}

export interface WorkerCallbacks {
  onStageChange: (stage: RenderStage, errorCode?: string) => Promise<void>;
  isCancelled: () => Promise<boolean>;
}

/**
 * Isolated FFmpeg render worker runner.
 * Enforces explicit state machine transitions, Redis-compatible payload contract,
 * and WORKER_JOB_TIMEOUT_SEC execution cap.
 */
export async function processRenderJob(
  payload: WorkerJobPayload,
  callbacks: WorkerCallbacks,
): Promise<{ ok: boolean; outputPath?: string; posterPath?: string; errorCode?: string }> {
  const ffmpegPath = process.env.FFMPEG_PATH ?? 'ffmpeg';
  const timeoutMs = Number(process.env.WORKER_JOB_TIMEOUT_SEC ?? 900) * 1000;
  let current: RenderStage = 'QUEUED';

  const transition = async (next: RenderStage, errorCode?: string) => {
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
    await transition('NORMALIZING');

    const plan = compileFfmpegRenderPlan({
      manifest: payload.manifest,
      assetPaths: payload.assetPaths,
      assetDurations: payload.assetDurations,
      tickerPresets: payload.tickerPresets,
      outputPath: payload.outputPath,
      posterPath: payload.posterPath,
    });

    await transition('COMPOSITING');
    await execFileAsync(ffmpegPath, plan.ffmpegArgs, { timeout: timeoutMs });
    await execFileAsync(ffmpegPath, plan.posterArgs, { timeout: timeoutMs });

    await transition('UPLOADING');
    await transition('COMPLETED');

    return {
      ok: true,
      outputPath: payload.outputPath,
      posterPath: payload.posterPath,
    };
  } catch (err) {
    const errorCode =
      err instanceof Error && 'code' in err && String((err as { code?: unknown }).code) === 'ETIMEDOUT'
        ? 'RENDER_TIMEOUT'
        : 'FFMPEG_FAILED';
    if (!isTerminalStage(current)) {
      await transition('FAILED', errorCode);
    }
    return { ok: false, errorCode };
  }
}
