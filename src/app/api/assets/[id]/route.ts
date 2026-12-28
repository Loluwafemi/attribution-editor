import { NextRequest, NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/request';

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const deleted = await auth.providers.assets.deleteById(auth.session.tenantId, id);
  if (!deleted) {
    return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
  }
  return NextResponse.json({ ok: true, id });
}
