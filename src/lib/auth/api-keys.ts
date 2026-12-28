import crypto from 'node:crypto';
import { z } from 'zod';
import { API_KEY_SCOPES, type ApiKeyScope } from './api-key-scopes';

export { API_KEY_SCOPES, type ApiKeyScope };

export const createApiKeySchema = z.object({
  name: z.string().trim().min(1).max(80),
  scopes: z.array(z.enum(API_KEY_SCOPES)).min(1),
  expiresInDays: z.number().int().min(1).max(365).optional(),
});

export type CreateApiKeyInput = z.infer<typeof createApiKeySchema>;

function getPepper(): string {
  const pepper = process.env.API_KEY_PEPPER;
  if (pepper) return pepper;
  if (process.env.NODE_ENV === 'production' || process.env.DATA_MODE === 'live') {
    throw new Error('API_KEY_PEPPER must be configured in production and live mode');
  }
  return 'dev-pepper-change-me';
}

export function generateApiKeyToken(): { plaintext: string; prefix: string } {
  const secret = crypto.randomBytes(24).toString('base64url');
  const plaintext = `ave_${secret}`;
  const prefix = plaintext.slice(0, 12);
  return { plaintext, prefix };
}

export function hashApiKey(
  plaintext: string,
  pepper = getPepper(),
): string {
  return crypto.createHmac('sha256', pepper).update(plaintext).digest('hex');
}

export function verifyApiKeyHash(
  plaintext: string,
  expectedHash: string,
  pepper = getPepper(),
): boolean {
  const actual = Buffer.from(hashApiKey(plaintext, pepper), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

export function hasRequiredScope(
  grantedScopes: readonly string[],
  requiredScope: ApiKeyScope,
): boolean {
  return grantedScopes.includes(requiredScope);
}
