import { NextRequest, NextResponse } from 'next/server';
import { requireRenderAccess } from '@/lib/auth/request';
import { createPresignedGetUrl } from '@/lib/storage/s3';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ jobId: string }> },
) {
  const auth = await requireRenderAccess(request.headers);
  if (!auth.ok) return auth.response;

  const { jobId } = await context.params;
  const job = await auth.providers.renders.getById(auth.session.tenantId, jobId);
  if (!job) {
    return NextResponse.json({ error: 'Render job not found' }, { status: 404 });
  }

  const artifact = request.nextUrl.searchParams.get('artifact');
  if (artifact !== null) {
    if (artifact !== 'output' && artifact !== 'poster') {
      return NextResponse.json({ error: 'Unknown render artifact' }, { status: 400 });
    }
    const storageKey = artifact === 'output' ? job.outputKey : job.posterKey;
    if (!storageKey) {
      return NextResponse.json({ error: 'Render artifact is not available' }, { status: 404 });
    }
    if (auth.providers.mode !== 'live') {
      return NextResponse.json(
        { error: 'Render artifacts are not materialized in mock mode' },
        { status: 501 },
      );
    }
    const url = await createPresignedGetUrl(auth.session.tenantId, storageKey);
    return NextResponse.redirect(url);
  }

  return NextResponse.json({
    jobId: job.id,
    stage: job.stage,
    progressPct: job.progressPct,
    outputUrl:
      auth.providers.mode === 'live' && job.outputKey
        ? `/api/renders/${encodeURIComponent(job.id)}?artifact=output`
        : null,
    posterUrl:
      auth.providers.mode === 'live' && job.posterKey
        ? `/api/renders/${encodeURIComponent(job.id)}?artifact=poster`
        : null,
    errorCode: job.errorCode,
  });
}
