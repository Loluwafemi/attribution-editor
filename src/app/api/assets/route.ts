import { NextRequest, NextResponse } from 'next/server';
import { requireScopedAccess } from '@/lib/auth/request';
import { ASSET_KINDS, type AssetKind } from '@/lib/uploads';

export async function GET(request: NextRequest) {
  const auth = await requireScopedAccess(request.headers, 'assets:read');
  if (!auth.ok) return auth.response;

  const rawKind = request.nextUrl.searchParams.get('kind');
  let kind: AssetKind | undefined;
  if (rawKind) {
    if (!ASSET_KINDS.includes(rawKind as AssetKind)) {
      return NextResponse.json({ error: `Invalid asset kind: ${rawKind}` }, { status: 400 });
    }
    kind = rawKind as AssetKind;
  }

  const assets = await auth.providers.assets.listByTenant(auth.session.tenantId, kind);
  return NextResponse.json({ assets });
}
