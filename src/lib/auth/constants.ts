export const GOOGLE_OAUTH_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/drive.file',
] as const;

export const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
export const GOOGLE_USERINFO_ENDPOINT = 'https://openidconnect.googleapis.com/v1/userinfo';

export const SESSION_COOKIE_NAME = 'ave_session';
export const OAUTH_STATE_COOKIE_NAME = 'ave_oauth_state';
export const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 7; // 7 days

export function getGoogleRedirectUri(): string {
  const baseUrl = (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, '');
  return `${baseUrl}/api/auth/callback/google`;
}

export function buildGoogleAuthUrl(state: string, clientId = process.env.GOOGLE_CLIENT_ID): string {
  if (!clientId) {
    throw new Error('GOOGLE_CLIENT_ID is not configured');
  }
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getGoogleRedirectUri(),
    response_type: 'code',
    scope: GOOGLE_OAUTH_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    state,
  });
  return `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`;
}
