import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/request';

export async function POST() {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const result = await auth.providers.drive.syncWorkspace(
    auth.session.tenantId,
    auth.session.userId,
  );
  const status =
    result.errorCode === 'DRIVE_TOKEN_EXPIRED'
      ? 401
      : result.errorCode === 'DRIVE_NOT_CONNECTED'
        ? 400
        : result.errorCode === 'DRIVE_SYNC_FAILED'
          ? 502
          : 200;

  return NextResponse.json(result, { status });
}
