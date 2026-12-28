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

export function generateApiKeyToken(): { plaintext: string; prefix: string } {
  const secret = crypto.randomBytes(24).toString('base64url');
  const plaintext = `ave_${secret}`;
  const prefix = plaintext.slice(0, 12);
  return { plaintext, prefix };
}

export function hashApiKey(
  plaintext: string,
  pepper = process.env.API_KEY_PEPPER ?? 'dev-pepper-change-me',
): string {
  return crypto.createHmac('sha256', pepper).update(plaintext).digest('hex');
}

export function verifyApiKeyHash(
  plaintext: string,
  expectedHash: string,
  pepper = process.env.API_KEY_PEPPER ?? 'dev-pepper-change-me',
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
