import { beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as getMissingAssets } from '@/app/api/projects/[id]/missing-assets/route';
import { PATCH as patchManifest } from '@/app/api/projects/[id]/manifest/route';
import { POST as createRender } from '@/app/api/renders/route';
import { GET as getFeatureFlags } from '@/app/api/feature-flags/route';
import type { CompositionManifestV1 } from '@/lib/manifest';
import { getDataProviders } from '@/lib/providers';
import { GUEST_TENANT_ID, resetMockStore } from '@/lib/providers/mock';
import { resetRateLimiterForTests } from '@/lib/rate-limit';

function jsonRequest(
  url: string,
  method: string,
  body: unknown,
  extraHeaders: Record<string, string> = {},
) {
  return new NextRequest(url, {
    method,
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
    body: JSON.stringify(body),
  });
}

function renderRequest(idempotencyKey: string, body: unknown) {
  return jsonRequest('http://localhost/api/renders', 'POST', body, {
    'Idempotency-Key': idempotencyKey,
  });
}

async function readManifest(): Promise<CompositionManifestV1> {
  const providers = getDataProviders('mock');
  const project = await providers.projects.getById(GUEST_TENANT_ID, 'project-demo-1');
  if (!project) throw new Error('seed project missing');
  return project.activeManifestJson;
}

describe('Phase 6 smoke test: happy path', () => {
  beforeEach(() => {
    resetMockStore();
  });

  it('reports no missing assets for the untouched seed project', async () => {
    const res = await getMissingAssets(new NextRequest('http://localhost/x'), {
      params: Promise.resolve({ id: 'project-demo-1' }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { missing: unknown[] };
    expect(body.missing).toEqual([]);
  });

  it('flags a missing-asset reference after the referenced asset is deleted, and the UI can relink it', async () => {
    const providers = getDataProviders('mock');

    const deleted = await providers.assets.deleteById(GUEST_TENANT_ID, 'asset-intro-1');
    expect(deleted).toBe(true);

    const missingRes = await getMissingAssets(new NextRequest('http://localhost/x'), {
      params: Promise.resolve({ id: 'project-demo-1' }),
    });
    const { missing } = (await missingRes.json()) as {
      missing: { path: string; assetId: string; reason: string }[];
    };
    expect(missing).toEqual([
      { path: 'slots.intro', assetId: 'asset-intro-1', expectedKind: 'intro', reason: 'deleted' },
    ]);

    // Simulate the UI's relink flow: swap the manifest's intro asset id and
    // autosave via the manifest PATCH route — the same path StudioShell uses.
    const manifest = await readManifest();
    const relinkedManifest = {
      ...manifest,
      slots: { ...manifest.slots, intro: { ...manifest.slots.intro!, assetId: 'asset-main-1' } },
    };
    const patchRes = await patchManifest(
      jsonRequest('http://localhost/api/projects/project-demo-1/manifest', 'PATCH', relinkedManifest),
      { params: Promise.resolve({ id: 'project-demo-1' }) },
    );
    expect(patchRes.status).toBe(200);

    const stillMissingRes = await getMissingAssets(new NextRequest('http://localhost/x'), {
      params: Promise.resolve({ id: 'project-demo-1' }),
    });
    const { missing: stillMissing } = (await stillMissingRes.json()) as { missing: unknown[] };
    expect(stillMissing).toEqual([]);
  });

  it('exposes the feature-flag registry to an authenticated session', async () => {
    const res = await getFeatureFlags();
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      featureFlags: Record<string, boolean>;
    };
    expect(body.featureFlags).toHaveProperty('FEATURE_4K_EXPORT');
    expect(body.featureFlags).toHaveProperty('FEATURE_ANIMATED_WATERMARK');
    expect(body.featureFlags).toHaveProperty('FEATURE_MULTI_TICKER_OVERLAP');
  });
});

describe('Phase 6 smoke test: feature gate enforcement on render enqueue', () => {
  beforeEach(() => {
    resetMockStore();
  });

  it('rejects a render request whose manifest has an animated watermark while the flag is off', async () => {
    delete process.env.FEATURE_ANIMATED_WATERMARK;
    const manifest = await readManifest();
    const gatedManifest = {
      ...manifest,
      watermark: { ...manifest.watermark!, animated: true },
    };

    const res = await createRender(
      renderRequest('idem-gate-1', {
        projectId: 'project-demo-1',
        manifest: gatedManifest,
        preset: 'standard_1080p',
      }),
    );
    expect(res.status).toBe(403);
    const body = (await res.json()) as { code: string; flag: string };
    expect(body.code).toBe('FEATURE_GATED');
    expect(body.flag).toBe('FEATURE_ANIMATED_WATERMARK');
  });

  it('rejects saving a manifest with a gated feature while the flag is off', async () => {
    delete process.env.FEATURE_ANIMATED_WATERMARK;
    const manifest = await readManifest();
    const gatedManifest = {
      ...manifest,
      watermark: { ...manifest.watermark!, animated: true },
    };

    const res = await patchManifest(
      jsonRequest('http://localhost/api/projects/project-demo-1/manifest', 'PATCH', gatedManifest),
      { params: Promise.resolve({ id: 'project-demo-1' }) },
    );
    expect(res.status).toBe(403);
    const body = (await res.json()) as { code: string; flag: string };
    expect(body.code).toBe('FEATURE_GATED');
    expect(body.flag).toBe('FEATURE_ANIMATED_WATERMARK');

    const unchangedManifest = await readManifest();
    expect(unchangedManifest.watermark?.animated).toBe(false);
  });
});

describe('Phase 6 smoke test: per-tenant active render job cap', () => {
  beforeEach(() => {
    resetMockStore();
  });

  it('returns 429 RENDER_ACTIVE_JOB_CAP once the tenant hits MAX_ACTIVE_JOBS_PER_TENANT', async () => {
    const original = process.env.MAX_ACTIVE_JOBS_PER_TENANT;
    process.env.MAX_ACTIVE_JOBS_PER_TENANT = '1';
    try {
      const manifest = await readManifest();
      const makeRequest = (idempotencyKey: string) =>
        renderRequest(idempotencyKey, {
          projectId: 'project-demo-1',
          manifest,
          preset: 'standard_1080p',
        });

      // The seed store already has one COMPLETED job (terminal, doesn't
      // count); this is the first *active* job for the tenant.
      const first = await createRender(makeRequest('idem-cap-1'));
      expect(first.status).toBe(202);

      const retry = await createRender(makeRequest('idem-cap-1'));
      expect(retry.status).toBe(202);
      expect(((await retry.json()) as { deduplicated: boolean }).deduplicated).toBe(true);

      const second = await createRender(makeRequest('idem-cap-2'));
      expect(second.status).toBe(429);
      const body = (await second.json()) as { code: string };
      expect(body.code).toBe('RENDER_ACTIVE_JOB_CAP');
      expect(second.headers.get('Retry-After')).toBeTruthy();
    } finally {
      if (original === undefined) delete process.env.MAX_ACTIVE_JOBS_PER_TENANT;
      else process.env.MAX_ACTIVE_JOBS_PER_TENANT = original;
    }
  });
});

describe('Phase 6 smoke test: rate limiting on the render API', () => {
  beforeEach(() => {
    resetMockStore();
    resetRateLimiterForTests();
  });

  it('returns 429 RATE_LIMITED once the render:write bucket is exhausted', async () => {
    const original = process.env.MAX_ACTIVE_JOBS_PER_TENANT;
    process.env.MAX_ACTIVE_JOBS_PER_TENANT = '1000'; // isolate from the job-cap test above
    try {
      const manifest = await readManifest();
      let lastStatus = 0;
      let lastBody: { code?: string } = {};
      for (let i = 0; i < 21; i += 1) {
        const res = await createRender(
          renderRequest(`idem-rate-${String(i)}`, {
            projectId: 'project-demo-1',
            manifest,
            preset: 'standard_1080p',
          }),
        );
        lastStatus = res.status;
        lastBody = (await res.json()) as { code?: string };
      }
      expect(lastStatus).toBe(429);
      expect(lastBody.code).toBe('RATE_LIMITED');
    } finally {
      if (original === undefined) delete process.env.MAX_ACTIVE_JOBS_PER_TENANT;
      else process.env.MAX_ACTIVE_JOBS_PER_TENANT = original;
    }
  });
});
