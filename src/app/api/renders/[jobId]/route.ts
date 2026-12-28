import { NextRequest, NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/request';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ jobId: string }> },
) {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const { jobId } = await context.params;
  const job = await auth.providers.renders.getById(auth.session.tenantId, jobId);
  if (!job) {
    return NextResponse.json({ error: 'Render job not found' }, { status: 404 });
  }

  return NextResponse.json({
    jobId: job.id,
    stage: job.stage,
    progressPct: job.progressPct,
    outputUrl: job.outputKey ? `/api/renders/${encodeURIComponent(job.id)}?artifact=output` : null,
    posterUrl: job.posterKey ? `/api/renders/${encodeURIComponent(job.id)}?artifact=poster` : null,
    outputKey: job.outputKey,
    posterKey: job.posterKey,
    errorCode: job.errorCode,
  });
}
