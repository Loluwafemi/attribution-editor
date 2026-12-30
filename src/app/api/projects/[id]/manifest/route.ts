import { NextRequest, NextResponse } from 'next/server';
import { requireScopedAccess } from '@/lib/auth/request';
import { assertManifestFeatureGates, FeatureGateError } from '@/lib/feature-flags';
import { safeValidateManifest } from '@/lib/manifest';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireScopedAccess(request.headers, 'projects:write');
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => null)) as { manifest?: unknown } | null;
  const candidate = body && 'manifest' in body ? body.manifest : body;
  const parsed = safeValidateManifest(candidate);

  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid CompositionManifestV1 payload',
        issues: parsed.error.issues,
      },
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

  const { id } = await context.params;
  const saved = await auth.providers.projects.saveManifest(auth.session.tenantId, id, {
    ...parsed.data,
    tenantId: auth.session.tenantId,
  });

  if (!saved) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  }

  return NextResponse.json({
    project: saved,
    autosavedAt: saved.autosavedAt?.toISOString() ?? null,
  });
}
