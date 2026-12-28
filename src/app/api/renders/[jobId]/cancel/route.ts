import { NextRequest, NextResponse } from 'next/server';
import { requireRenderAccess } from '@/lib/auth/request';

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ jobId: string }> },
) {
  const auth = await requireRenderAccess(_request.headers);
  if (!auth.ok) return auth.response;

  const { jobId } = await context.params;
  const job = await auth.providers.renders.cancel(auth.session.tenantId, jobId);
  if (!job) {
    return NextResponse.json({ error: 'Render job not found' }, { status: 404 });
  }
  return NextResponse.json({
    jobId: job.id,
    stage: job.stage,
    progressPct: job.progressPct,
    errorCode: job.errorCode,
  });
}
