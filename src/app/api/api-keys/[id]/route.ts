import { NextRequest, NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/request';

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const revoked = await auth.providers.apiKeys.revoke(auth.session.tenantId, id);
  if (!revoked) {
    return NextResponse.json({ error: 'API key not found' }, { status: 404 });
  }
  return NextResponse.json({ ok: true, id });
}
