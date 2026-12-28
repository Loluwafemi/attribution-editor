import { NextRequest, NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/request';

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const result = await auth.providers.assets.completeUpload(auth.session.tenantId, id);
  if (!result) {
    return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
  }
  return NextResponse.json(result);
}
