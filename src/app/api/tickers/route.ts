import { NextRequest, NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/request';
import { newsTickerCreateSchema } from '@/lib/tickers';

export async function GET() {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const tickers = await auth.providers.tickers.listByTenant(auth.session.tenantId);
  return NextResponse.json({ tickers });
}

export async function POST(request: NextRequest) {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = newsTickerCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid ticker payload' },
      { status: 400 },
    );
  }

  const ticker = await auth.providers.tickers.create(auth.session.tenantId, parsed.data);
  return NextResponse.json({ ticker }, { status: 201 });
}
