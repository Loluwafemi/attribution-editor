import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/request';
import { safeValidateManifest } from '@/lib/manifest';
import { getExportPresetById, isPresetEnabled } from '@/lib/render/presets';

export async function POST(request: NextRequest) {
  const auth = await requireSession();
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

  const presetId = body.preset ?? 'standard_1080p';
  const preset = getExportPresetById(presetId);
  if (preset && !isPresetEnabled(preset)) {
    return NextResponse.json(
      { error: `Preset "${preset.label}" is gated behind ${preset.featureFlag}` },
      { status: 403 },
    );
  }

  const idempotencyKey =
    request.headers.get('Idempotency-Key')?.trim() ||
    `auto_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;

  const { job, deduplicated } = await auth.providers.renders.enqueue(auth.session.tenantId, {
    projectId: body.projectId,
    idempotencyKey,
    manifest: { ...parsed.data, tenantId: auth.session.tenantId },
    preset: presetId,
  });

  return NextResponse.json(
    {
      jobId: job.id,
      stage: job.stage,
      progressPct: job.progressPct,
      deduplicated,
    },
    { status: 202 },
  );
}
