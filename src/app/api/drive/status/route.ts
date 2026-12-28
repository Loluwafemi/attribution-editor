import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/request';

export async function GET() {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const status = await auth.providers.drive.getStatus(
    auth.session.tenantId,
    auth.session.userId,
  );
  return NextResponse.json(status);
}
