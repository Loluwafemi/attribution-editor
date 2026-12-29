import { NextRequest, NextResponse } from 'next/server';
import { requireRenderAccess } from '@/lib/auth/request';
import { assertManifestFeatureGates, FeatureGateError } from '@/lib/feature-flags';
import { safeValidateManifest } from '@/lib/manifest';
import { getExportPresetById, isPresetEnabled } from '@/lib/render/presets';
import { RenderQueueUnavailableError } from '@/lib/render/queue';
import { RenderQuotaExceededError } from '@/lib/render/quota';

export async function POST(request: NextRequest) {
  const auth = await requireRenderAccess(request.headers);
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => null)) as {
    projectId?: string;
    manifest?: unknown;
    preset?: string;
  } | null;

  if (!body?.projectId || !body.manifest) {
    return NextResponse.json(
      { error: 'projectId and manifest are required' },
      { status: 400 },
    );
  }

  const parsed = safeValidateManifest(body.manifest);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid CompositionManifestV1' },
      { status: 400 },
    );
  }

  try {
    assertManifestFeatureGates(parsed.data);
  } catch (error) {
    if (error instanceof FeatureGateError) {
      return NextResponse.json(
        { error: error.message, code: 'FEATURE_GATED', flag: error.flag },
        { status: 403 },
      );
    }
    throw error;
  }

  const presetId = body.preset ?? 'standard_1080p';
  const preset = getExportPresetById(presetId);
  if (!preset) {
    return NextResponse.json({ error: 'Unknown export preset' }, { status: 400 });
  }
  if (!isPresetEnabled(preset)) {
    return NextResponse.json(
      { error: `Preset "${preset.label}" is gated behind ${preset.featureFlag}` },
      { status: 403 },
    );
  }

  const project = await auth.providers.projects.getById(auth.session.tenantId, body.projectId);
  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  }

  const idempotencyKey = request.headers.get('Idempotency-Key')?.trim();
  if (!idempotencyKey || idempotencyKey.length > 200) {
    return NextResponse.json(
      { error: 'A valid Idempotency-Key header is required' },
      { status: 400 },
    );
  }

  let result;
  try {
    result = await auth.providers.renders.enqueue(auth.session.tenantId, {
      projectId: body.projectId,
      idempotencyKey,
      manifest: {
        ...parsed.data,
        tenantId: auth.session.tenantId,
        projectId: body.projectId,
        output: {
          ...parsed.data.output,
          resolution: preset.resolution,
          aspectRatio: preset.aspectRatio,
          fps: preset.fps,
          format: preset.format,
        },
      },
      preset: presetId,
    });
  } catch (error) {
    if (error instanceof RenderQueueUnavailableError) {
      return NextResponse.json(
        { error: error.message, code: 'RENDER_QUEUE_UNAVAILABLE' },
        { status: 503 },
      );
    }
    if (error instanceof RenderQuotaExceededError) {
      const retryAfterSec = 60;
      return NextResponse.json(
        {
          error: error.message,
          code: error.code,
          retryAfterSec,
        },
        { status: 429, headers: { 'Retry-After': String(retryAfterSec) } },
      );
    }
    throw error;
  }

  return NextResponse.json(
    {
      jobId: result.job.id,
      stage: result.job.stage,
      progressPct: result.job.progressPct,
      deduplicated: result.deduplicated,
    },
    { status: 202 },
  );
}
