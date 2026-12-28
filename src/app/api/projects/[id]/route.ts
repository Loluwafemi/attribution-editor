import { NextRequest, NextResponse } from 'next/server';
import { requireScopedAccess } from '@/lib/auth/request';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireScopedAccess(_request.headers, 'projects:write');
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const project = await auth.providers.projects.getById(auth.session.tenantId, id);
  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  }
  return NextResponse.json({ project });
}
