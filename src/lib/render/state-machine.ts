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
  QUEUED: ['PROBING', 'FAILED'],
  PROBING: ['NORMALIZING', 'FAILED'],
  NORMALIZING: ['COMPOSITING', 'FAILED'],
  COMPOSITING: ['UPLOADING', 'FAILED'],
  UPLOADING: ['COMPLETED', 'FAILED'],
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
