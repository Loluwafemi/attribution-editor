import { isTerminalStage, type RenderStage } from '@/lib/render/state-machine';

export type RenderQuotaCode = 'RENDER_ACTIVE_JOB_CAP' | 'RENDER_MONTHLY_MINUTES_EXCEEDED';

export class RenderQuotaExceededError extends Error {
  readonly code: RenderQuotaCode;

  constructor(code: RenderQuotaCode, message: string) {
    super(message);
    this.name = 'RenderQuotaExceededError';
    this.code = code;
  }
}

/** `MAX_ACTIVE_JOBS_PER_TENANT` from env.example.md; guards against AI batch bursts. */
export function getMaxActiveJobsPerTenant(): number {
  const raw = Number(process.env.MAX_ACTIVE_JOBS_PER_TENANT ?? 2);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 2;
}

export function countActiveStages(stages: readonly RenderStage[]): number {
  return stages.filter((stage) => !isTerminalStage(stage)).length;
}

/** Throws when a tenant already has `MAX_ACTIVE_JOBS_PER_TENANT` non-terminal render jobs. */
export function assertActiveJobCapAvailable(activeStages: readonly RenderStage[]): void {
  const cap = getMaxActiveJobsPerTenant();
  const active = countActiveStages(activeStages);
  if (active >= cap) {
    throw new RenderQuotaExceededError(
      'RENDER_ACTIVE_JOB_CAP',
      `Tenant already has ${active} active render job(s), which meets the cap of ${cap}. ` +
        'Wait for a job to finish or cancel one before queuing another.',
    );
  }
}

/** Throws when this month's completed render minutes already meet/exceed the tenant's quota. */
export function assertMonthlyMinutesAvailable(
  usedMinutesThisMonth: number,
  quotaRenderMinutes: number,
): void {
  if (usedMinutesThisMonth >= quotaRenderMinutes) {
    throw new RenderQuotaExceededError(
      'RENDER_MONTHLY_MINUTES_EXCEEDED',
      `Tenant has rendered ${usedMinutesThisMonth.toFixed(1)} of ${quotaRenderMinutes} quota ` +
        'minutes this month. Upgrade the plan tier or wait for next month\'s reset.',
    );
  }
}
