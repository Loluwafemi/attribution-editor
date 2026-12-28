import { cookies } from 'next/headers';
import type { SessionUser } from '@/lib/providers/types';
import { SESSION_COOKIE_NAME } from './constants';
import { verifySessionToken } from './crypto';

export async function getServerSession(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}
