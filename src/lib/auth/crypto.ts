import crypto from 'node:crypto';
import type { SessionUser } from '@/lib/providers/types';

function deriveKey(rawSecret: string): Buffer {
  return crypto.createHash('sha256').update(rawSecret).digest();
}

export function encryptToken(plaintext: string, rawSecret = process.env.TOKEN_ENCRYPTION_KEY): string {
  if (!rawSecret) {
    throw new Error('TOKEN_ENCRYPTION_KEY is not configured');
  }
  const key = deriveKey(rawSecret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${authTag.toString('base64url')}.${ciphertext.toString('base64url')}`;
}

export function decryptToken(encoded: string, rawSecret = process.env.TOKEN_ENCRYPTION_KEY): string {
  if (!rawSecret) {
    throw new Error('TOKEN_ENCRYPTION_KEY is not configured');
  }
  const parts = encoded.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted token payload');
  }
  const [ivPart, tagPart, dataPart] = parts;
  const key = deriveKey(rawSecret);
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(ivPart, 'base64url'),
  );
  decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(dataPart, 'base64url')),
    decipher.final(),
  ]);
  return plaintext.toString('utf8');
}

interface SessionPayload {
  user: SessionUser;
  exp: number;
}

export function signSessionToken(
  user: SessionUser,
  ttlSec: number,
  secret = process.env.AUTH_SECRET,
): string {
  if (!secret) {
    throw new Error('AUTH_SECRET is not configured');
  }
  const payload: SessionPayload = {
    user,
    exp: Math.floor(Date.now() / 1000) + ttlSec,
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifySessionToken(
  token: string,
  secret = process.env.AUTH_SECRET,
): SessionUser | null {
  if (!secret) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
    if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed.user;
  } catch {
    return null;
  }
}
