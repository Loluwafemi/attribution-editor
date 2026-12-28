import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/request';

export async function DELETE() {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  await auth.providers.drive.disconnect(auth.session.tenantId, auth.session.userId);
  return NextResponse.json({ ok: true, connected: false });
}
