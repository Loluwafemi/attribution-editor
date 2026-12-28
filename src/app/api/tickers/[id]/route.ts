import { NextRequest, NextResponse } from 'next/server';
import { requireScopedAccess } from '@/lib/auth/request';
import { newsTickerUpdateSchema } from '@/lib/tickers';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireScopedAccess(request.headers, 'tickers:write');
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = newsTickerUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid ticker update payload' },
      { status: 400 },
    );
  }

  const { id } = await context.params;
  const ticker = await auth.providers.tickers.update(auth.session.tenantId, id, parsed.data);
  if (!ticker) {
    return NextResponse.json({ error: 'Ticker not found' }, { status: 404 });
  }
  return NextResponse.json({ ticker });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireScopedAccess(_request.headers, 'tickers:write');
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const deleted = await auth.providers.tickers.deleteById(auth.session.tenantId, id);
  if (!deleted) {
    return NextResponse.json({ error: 'Ticker not found' }, { status: 404 });
  }
  return NextResponse.json({ ok: true, id });
}
