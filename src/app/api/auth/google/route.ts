import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { buildGoogleAuthUrl, OAUTH_STATE_COOKIE_NAME } from '@/lib/auth/constants';

export async function GET() {
  if ((process.env.DATA_MODE ?? 'mock') === 'mock') {
    return NextResponse.json(
      { error: 'OAuth redirect is disabled in DATA_MODE=mock (Guest session active)' },
      { status: 400 },
    );
  }

  try {
    const state = crypto.randomBytes(24).toString('base64url');
    const url = buildGoogleAuthUrl(state);
    const response = NextResponse.redirect(url);
    response.cookies.set(OAUTH_STATE_COOKIE_NAME, state, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 10,
    });
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'OAuth initialization failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
