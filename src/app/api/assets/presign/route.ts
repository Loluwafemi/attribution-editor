import { NextRequest, NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/request';
import { validateUploadRequest } from '@/lib/uploads';

export async function POST(request: NextRequest) {
  const auth = await requireSession('uploads:presign');
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const validation = validateUploadRequest(body);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  try {
    const result = await auth.providers.assets.createPresignedUpload(
      auth.session.tenantId,
      validation.data,
    );
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to create presigned upload';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
