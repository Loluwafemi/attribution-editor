import { NextRequest, NextResponse } from 'next/server';
import { requireScopedAccess } from '@/lib/auth/request';
import { findMissingAssetRefs } from '@/lib/missing-assets';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireScopedAccess(request.headers, 'projects:write');
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const project = await auth.providers.projects.getById(auth.session.tenantId, id);
  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  }

  const tenantAssets = await auth.providers.assets.listByTenant(auth.session.tenantId);
  const missing = findMissingAssetRefs(project.activeManifestJson, tenantAssets);

  return NextResponse.json({ missing });
}
