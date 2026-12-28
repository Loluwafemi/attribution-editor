import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { getDb, type Database } from '@/db';
import { driveSyncLinks, tenants, users } from '@/db/schema';
import type { SessionUser } from '@/lib/providers/types';
import { encryptToken } from './crypto';

export interface GoogleUserProfile {
  sub: string;
  email: string;
  name: string;
  picture?: string;
}

export interface GoogleTokenBundle {
  accessToken: string;
  refreshToken?: string;
  expiresInSec?: number;
}

export function deriveTenantSlug(email: string, sub: string): string {
  const localPart = email
    .split('@')[0]
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 28);
  const hash = crypto.createHash('sha256').update(sub).digest('hex').slice(0, 8);
  return `${localPart || 'creator'}-${hash}`;
}

export async function provisionTenantForGoogleUser(
  profile: GoogleUserProfile,
  tokens: GoogleTokenBundle,
  db: Database = getDb(),
): Promise<SessionUser> {
  const tokenExpiresAt = tokens.expiresInSec
    ? new Date(Date.now() + tokens.expiresInSec * 1000)
    : null;
  const encryptedAccessToken = encryptToken(tokens.accessToken);
  const encryptedRefreshToken = tokens.refreshToken
    ? encryptToken(tokens.refreshToken)
    : null;

  return db.transaction(async (tx) => {
    const existingUsers = await tx
      .select()
      .from(users)
      .where(eq(users.googleSub, profile.sub))
      .limit(1);

    let userRecord = existingUsers[0];

    if (!userRecord) {
      const tenantId = `ten_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const userId = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const slug = deriveTenantSlug(profile.email, profile.sub);

      await tx.insert(tenants).values({
        id: tenantId,
        name: `${profile.name}'s Studio`,
        slug,
        planTier: 'free',
        quotaRenderMinutes: 60,
        retentionDays: 30,
      });

      const inserted = await tx
        .insert(users)
        .values({
          id: userId,
          tenantId,
          googleSub: profile.sub,
          email: profile.email,
          name: profile.name,
          avatarUrl: profile.picture ?? null,
          role: 'owner',
        })
        .returning();

      userRecord = inserted[0];
    } else {
      const updated = await tx
        .update(users)
        .set({
          email: profile.email,
          name: profile.name,
          avatarUrl: profile.picture ?? userRecord.avatarUrl,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userRecord.id))
        .returning();

      userRecord = updated[0];
    }

    const linkId = `drv_${crypto
      .createHash('sha256')
      .update(`${userRecord.tenantId}:${userRecord.id}`)
      .digest('hex')
      .slice(0, 16)}`;

    await tx
      .insert(driveSyncLinks)
      .values({
        id: linkId,
        tenantId: userRecord.tenantId,
        userId: userRecord.id,
        encryptedAccessToken,
        encryptedRefreshToken,
        tokenExpiresAt,
        status: 'connected',
      })
      .onConflictDoUpdate({
        target: [driveSyncLinks.tenantId, driveSyncLinks.userId],
        set: {
          encryptedAccessToken,
          ...(encryptedRefreshToken ? { encryptedRefreshToken } : {}),
          tokenExpiresAt,
          status: 'connected',
          updatedAt: new Date(),
        },
      });

    return {
      userId: userRecord.id,
      tenantId: userRecord.tenantId,
      email: userRecord.email,
      name: userRecord.name,
      avatarUrl: userRecord.avatarUrl,
      role: userRecord.role,
      isGuest: false,
    };
  });
}
