import { NextResponse } from 'next/server';
import { getDataProviders } from '@/lib/providers';
import type { DataProviders, SessionUser } from '@/lib/providers/types';

export async function requireSession(): Promise<
  | { ok: true; session: SessionUser; providers: DataProviders }
  | { ok: false; response: NextResponse }
> {
  const providers = getDataProviders();
  const session = await providers.auth.getSession();

  if (!session) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Authentication required' }, { status: 401 }),
    };
  }

  return { ok: true, session, providers };
}
