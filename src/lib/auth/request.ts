import { NextResponse } from 'next/server';
import { getDataProviders } from '@/lib/providers';
import type { DataProviders, SessionUser } from '@/lib/providers/types';
import { hasRequiredScope, type ApiKeyScope } from './api-keys';

function bearerToken(headers: Headers): string | null {
  const authorization = headers.get('authorization');
  if (!authorization) return null;
  const match = /^Bearer\s+(ave_[A-Za-z0-9_-]+)$/i.exec(authorization.trim());
  return match?.[1] ?? '';
}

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

export async function requireScopedAccess(
  headers: Headers,
  requiredScope: ApiKeyScope,
): Promise<
  | { ok: true; session: SessionUser; providers: DataProviders; viaApiKey: boolean }
  | { ok: false; response: NextResponse }
> {
  const providers = getDataProviders();
  const token = bearerToken(headers);

  if (token === '') {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Invalid bearer token' }, { status: 401 }),
    };
  }

  if (token) {
    const apiKey = await providers.apiKeys.authenticate(token);
    if (!apiKey) {
      return {
        ok: false,
        response: NextResponse.json({ error: 'Invalid or expired API key' }, { status: 401 }),
      };
    }
    if (!hasRequiredScope(apiKey.scopes, requiredScope)) {
      return {
        ok: false,
        response: NextResponse.json({ error: 'API key lacks required scope' }, { status: 403 }),
      };
    }
    return {
      ok: true,
      viaApiKey: true,
      providers,
      session: {
        userId: `api-key:${apiKey.id}`,
        tenantId: apiKey.tenantId,
        email: '',
        name: apiKey.name,
        avatarUrl: null,
        role: 'owner',
        isGuest: false,
      },
    };
  }

  const session = await providers.auth.getSession();
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Authentication required' }, { status: 401 }),
    };
  }
  return { ok: true, session, providers, viaApiKey: false };
}

export function requireRenderAccess(headers: Headers) {
  return requireScopedAccess(headers, 'render:write');
}
