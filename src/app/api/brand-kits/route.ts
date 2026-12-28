import { NextRequest, NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/request';
import { brandKitUpsertSchema } from '@/lib/brand-kit';

export async function GET() {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const brandKits = await auth.providers.brandKits.listByTenant(auth.session.tenantId);
  return NextResponse.json({ brandKits });
}

export async function POST(request: NextRequest) {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = brandKitUpsertSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid brand kit payload' },
      { status: 400 },
    );
  }

  const brandKit = await auth.providers.brandKits.upsert(auth.session.tenantId, parsed.data);
  return NextResponse.json({ brandKit }, { status: 201 });
}
