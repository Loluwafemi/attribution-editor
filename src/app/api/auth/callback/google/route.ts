import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import {
  getGoogleRedirectUri,
  GOOGLE_TOKEN_ENDPOINT,
  GOOGLE_USERINFO_ENDPOINT,
  OAUTH_STATE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SEC,
} from '@/lib/auth/constants';
import { signSessionToken } from '@/lib/auth/crypto';
import {
  provisionTenantForGoogleUser,
  type GoogleUserProfile,
} from '@/lib/auth/provisioning';

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code');
  const state = request.nextUrl.searchParams.get('state');
  const oauthError = request.nextUrl.searchParams.get('error');

  if (oauthError) {
    return NextResponse.json({ error: `OAuth error: ${oauthError}` }, { status: 400 });
  }

  const cookieStore = await cookies();
  const storedState = cookieStore.get(OAUTH_STATE_COOKIE_NAME)?.value;

  if (!code || !state || !storedState || state !== storedState) {
    return NextResponse.json({ error: 'Invalid OAuth state or missing code' }, { status: 400 });
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return NextResponse.json({ error: 'Google OAuth credentials are not configured' }, { status: 500 });
  }

  const tokenRes = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: getGoogleRedirectUri(),
      grant_type: 'authorization_code',
    }),
  });

  if (!tokenRes.ok) {
    return NextResponse.json({ error: 'Failed to exchange Google OAuth code' }, { status: 502 });
  }

  const tokenData = (await tokenRes.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
  };

  const profileRes = await fetch(GOOGLE_USERINFO_ENDPOINT, {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });

  if (!profileRes.ok) {
    return NextResponse.json({ error: 'Failed to fetch Google user profile' }, { status: 502 });
  }

  const profile = (await profileRes.json()) as GoogleUserProfile;
  const sessionUser = await provisionTenantForGoogleUser(profile, {
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token,
    expiresInSec: tokenData.expires_in,
  });

  const signedSession = signSessionToken(sessionUser, SESSION_MAX_AGE_SEC);
  const appUrl = (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, '');
  const response = NextResponse.redirect(`${appUrl}/`);

  response.cookies.delete(OAUTH_STATE_COOKIE_NAME);
  response.cookies.set(SESSION_COOKIE_NAME, signedSession, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_MAX_AGE_SEC,
  });

  return response;
}
