import { Queue } from 'bullmq';

export const RENDER_QUEUE_NAME = 'attribution-render';

export interface RenderQueuePayload {
  tenantId: string;
  jobId: string;
}

export class RenderQueueUnavailableError extends Error {
  constructor(options?: ErrorOptions) {
    super('Render queue is unavailable', options);
    this.name = 'RenderQueueUnavailableError';
  }
}

export function getRedisConnectionOptions() {
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) throw new Error('REDIS_URL is required for render queue operations');

  const parsed = new URL(redisUrl);
  if (parsed.protocol !== 'redis:' && parsed.protocol !== 'rediss:') {
    throw new Error('REDIS_URL must use redis:// or rediss://');
  }

  const database = parsed.pathname.length > 1 ? Number(parsed.pathname.slice(1)) : 0;
  if (!Number.isInteger(database) || database < 0) {
    throw new Error('REDIS_URL contains an invalid database number');
  }

  return {
    host: parsed.hostname,
    port: Number(parsed.port || 6379),
    username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
    password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
    db: database,
    tls: parsed.protocol === 'rediss:' ? {} : undefined,
    maxRetriesPerRequest: null,
  };
}

/**
 * Phase 6 recovery policy: a render that fails transiently (FFmpeg crash,
 * transient S3/network error, etc.) gets up to 2 automatic retries with
 * exponential backoff before it is marked permanently FAILED. See
 * render-worker.ts for how the DB stage reflects a pending retry (QUEUED)
 * vs. a final failure (FAILED).
 */
export const RENDER_JOB_DEFAULT_OPTIONS = {
  attempts: 3,
  backoff: { type: 'exponential' as const, delay: 5_000 },
  removeOnComplete: { age: 86_400, count: 1_000 },
  removeOnFail: { age: 604_800, count: 5_000 },
};

const globalForQueue = globalThis as typeof globalThis & {
  __aveRenderQueue?: Queue<RenderQueuePayload>;
};

export function getRenderQueue(): Queue<RenderQueuePayload> {
  if (!globalForQueue.__aveRenderQueue) {
    globalForQueue.__aveRenderQueue = new Queue<RenderQueuePayload>(RENDER_QUEUE_NAME, {
      connection: getRedisConnectionOptions(),
      defaultJobOptions: RENDER_JOB_DEFAULT_OPTIONS,
    });
  }
  return globalForQueue.__aveRenderQueue;
}

export async function closeRenderQueue(): Promise<void> {
  const queue = globalForQueue.__aveRenderQueue;
  if (!queue) return;
  delete globalForQueue.__aveRenderQueue;
  await queue.close();
}
