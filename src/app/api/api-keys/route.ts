import { NextRequest, NextResponse } from 'next/server';
import { createApiKeySchema } from '@/lib/auth/api-keys';
import { requireSession } from '@/lib/auth/request';

export async function GET() {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const keys = await auth.providers.apiKeys.listByTenant(auth.session.tenantId);
  return NextResponse.json({ apiKeys: keys });
}

export async function POST(request: NextRequest) {
  const auth = await requireSession('api-keys:write');
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = createApiKeySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid API key payload' },
      { status: 400 },
    );
  }

  const created = await auth.providers.apiKeys.create(auth.session.tenantId, parsed.data);
  return NextResponse.json(
    {
      apiKey: created.key,
      plaintextToken: created.plaintextToken, // Returned once only
    },
    { status: 201 },
  );
}
