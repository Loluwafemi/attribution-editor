import { NextResponse } from 'next/server';
import { GOOGLE_OAUTH_SCOPES } from '@/lib/auth/constants';
import { getDataProviders } from '@/lib/providers';

export async function GET() {
  const providers = getDataProviders();
  const session = await providers.auth.getSession();

  return NextResponse.json({
    status: 'ok',
    dataMode: providers.mode,
    tenantId: session?.tenantId ?? null,
    isGuest: session?.isGuest ?? false,
    dbConfigured: Boolean(process.env.DATABASE_URL),
    oauthConfigured: Boolean(
      process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
    ),
    oauthScopes: GOOGLE_OAUTH_SCOPES,
  });
}
