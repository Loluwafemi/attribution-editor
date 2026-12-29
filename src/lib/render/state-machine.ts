export const RENDER_STAGES = [
  'QUEUED',
  'PROBING',
  'NORMALIZING',
  'COMPOSITING',
  'UPLOADING',
  'COMPLETED',
  'FAILED',
] as const;

export type RenderStage = (typeof RENDER_STAGES)[number];

export const ALLOWED_TRANSITIONS: Record<RenderStage, readonly RenderStage[]> = {
  // QUEUED is also a valid *target* from every non-terminal stage: the retry/
  // recovery policy requeues a job that failed transiently but still has
  // BullMQ attempts remaining (see render-worker.ts), rather than marking it
  // permanently FAILED while a retry with backoff is still pending.
  QUEUED: ['PROBING', 'FAILED'],
  PROBING: ['NORMALIZING', 'FAILED', 'QUEUED'],
  NORMALIZING: ['COMPOSITING', 'FAILED', 'QUEUED'],
  COMPOSITING: ['UPLOADING', 'FAILED', 'QUEUED'],
  UPLOADING: ['COMPLETED', 'FAILED', 'QUEUED'],
  COMPLETED: [],
  FAILED: [],
};

export const STAGE_PROGRESS_PCT: Record<RenderStage, number> = {
  QUEUED: 5,
  PROBING: 18,
  NORMALIZING: 40,
  COMPOSITING: 72,
  UPLOADING: 92,
  COMPLETED: 100,
  FAILED: 0,
};

export function canTransitionStage(from: RenderStage, to: RenderStage): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function assertTransitionStage(from: RenderStage, to: RenderStage): void {
  if (!canTransitionStage(from, to)) {
    throw new Error(`Invalid render stage transition: ${from} -> ${to}`);
  }
}

export function isTerminalStage(stage: RenderStage): boolean {
  return stage === 'COMPLETED' || stage === 'FAILED';
}

export function getNextHappyPathStage(stage: RenderStage): RenderStage {
  switch (stage) {
    case 'QUEUED':
      return 'PROBING';
    case 'PROBING':
      return 'NORMALIZING';
    case 'NORMALIZING':
      return 'COMPOSITING';
    case 'COMPOSITING':
      return 'UPLOADING';
    case 'UPLOADING':
      return 'COMPLETED';
    case 'COMPLETED':
      return 'COMPLETED';
    case 'FAILED':
      return 'FAILED';
  }
}
