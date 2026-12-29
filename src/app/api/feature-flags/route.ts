import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/request';
import { listFeatureFlags } from '@/lib/feature-flags';

export async function GET() {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  return NextResponse.json({ featureFlags: listFeatureFlags() });
}
