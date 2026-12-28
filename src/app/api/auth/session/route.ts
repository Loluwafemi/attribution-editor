import { NextResponse } from 'next/server';
import { getDataProviders } from '@/lib/providers';

export async function GET() {
  const providers = getDataProviders();
  const session = await providers.auth.getSession();
  return NextResponse.json({ mode: providers.mode, session });
}
