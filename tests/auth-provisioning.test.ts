import { describe, expect, it } from 'vitest';
import { buildGoogleAuthUrl, GOOGLE_OAUTH_SCOPES } from '@/lib/auth/constants';
import {
  decryptToken,
  encryptToken,
  signSessionToken,
  verifySessionToken,
} from '@/lib/auth/crypto';
import { deriveTenantSlug } from '@/lib/auth/provisioning';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { assets, newsTickers, renderJobs } from '@/db/schema';

describe('Google OAuth, crypto & schema readiness', () => {
  it('builds Google OAuth URL with required openid, email, profile, and drive.file scopes', () => {
    const url = new URL(buildGoogleAuthUrl('csrf-state-123', 'test-client-id'));
    expect(url.searchParams.get('client_id')).toBe('test-client-id');
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('state')).toBe('csrf-state-123');
    const scopes = (url.searchParams.get('scope') ?? '').split(' ');
    for (const requiredScope of GOOGLE_OAUTH_SCOPES) {
      expect(scopes).toContain(requiredScope);
    }
    expect(scopes).toContain('https://www.googleapis.com/auth/drive.file');
  });

  it('encrypts and decrypts OAuth tokens with AES-256-GCM', () => {
    const secret = 'test-token-encryption-key-32bytes';
    const encrypted = encryptToken('ya29.mock-access-token', secret);
    expect(encrypted).not.toContain('ya29.mock-access-token');
    expect(decryptToken(encrypted, secret)).toBe('ya29.mock-access-token');
  });

  it('signs and verifies HMAC session tokens and rejects tampering', () => {
    const secret = 'test-auth-secret-key';
    const user = {
      userId: 'usr_1',
      tenantId: 'ten_1',
      email: 'creator@example.com',
      name: 'Creator',
      avatarUrl: null,
      role: 'owner' as const,
      isGuest: false,
    };
    const token = signSessionToken(user, 600, secret);
    expect(verifySessionToken(token, secret)).toEqual(user);
    expect(verifySessionToken(`${token}x`, secret)).toBeNull();
  });

  it('derives deterministic URL-safe tenant slugs', () => {
    const slugA = deriveTenantSlug('Ada.Lovelace@Example.com', 'google-sub-123');
    const slugB = deriveTenantSlug('Ada.Lovelace@Example.com', 'google-sub-123');
    expect(slugA).toBe(slugB);
    expect(slugA).toMatch(/^[a-z0-9-]+$/);
  });

  it('defines tenant_id, news_tickers, assets.waveform_key, and render_jobs.poster_key in schema', () => {
    const assetCols = getTableConfig(assets).columns.map((c) => c.name);
    const renderCols = getTableConfig(renderJobs).columns.map((c) => c.name);
    const tickerCols = getTableConfig(newsTickers).columns.map((c) => c.name);

    expect(assetCols).toEqual(expect.arrayContaining(['tenant_id', 'waveform_key']));
    expect(renderCols).toEqual(expect.arrayContaining(['tenant_id', 'poster_key', 'output_key']));
    expect(tickerCols).toEqual(expect.arrayContaining(['tenant_id', 'items_json', 'speed_px_per_sec']));
  });
});
