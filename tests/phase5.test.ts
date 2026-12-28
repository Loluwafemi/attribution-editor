import { beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as createRender } from '@/app/api/renders/route';
import {
  generateApiKeyToken,
  hashApiKey,
  hasRequiredScope,
  verifyApiKeyHash,
} from '@/lib/auth/api-keys';
import { requireRenderAccess } from '@/lib/auth/request';
import type { CompositionManifestV1 } from '@/lib/manifest';
import { getDataProviders } from '@/lib/providers';
import { GUEST_TENANT_ID, resetMockStore } from '@/lib/providers/mock';
import {
  compileFfmpegRenderPlan,
  resolveOutputDimensions,
} from '@/lib/render/ffmpeg-compiler';
import {
  estimateOutputSizeMb,
  getExportPresetById,
} from '@/lib/render/presets';
import {
  assertTransitionStage,
  canTransitionStage,
  isTerminalStage,
} from '@/lib/render/state-machine';

const manifestFixture: CompositionManifestV1 = {
  version: '1.0',
  tenantId: GUEST_TENANT_ID,
  projectId: 'project-demo-1',
  output: {
    resolution: '1080p',
    aspectRatio: '9:16',
    fitMode: 'fill',
    fps: 30,
    format: 'mp4',
    posterFrameSec: 12,
  },
  slots: {
    intro: {
      assetId: 'asset-intro-1',
      trimStartSec: 0,
      trimEndSec: 4,
      volume: 1,
      muted: false,
      fadeInSec: 0.2,
      fadeOutSec: 0.3,
      transitionOut: { type: 'cross_dissolve', durationSec: 0.5 },
    },
    main: {
      assetId: 'asset-main-1',
      trimStartSec: 2,
      trimEndSec: 32,
      volume: 0.9,
      muted: false,
      fadeInSec: 0,
      fadeOutSec: 0.5,
      transitionOut: { type: 'fade_to_black', durationSec: 0.5 },
    },
    cast: null,
    outro: {
      assetId: 'asset-outro-1',
      trimStartSec: 0,
      trimEndSec: 5,
      volume: 1,
      muted: true,
      fadeInSec: 0,
      fadeOutSec: 0.4,
    },
  },
  pipFlyer: {
    assetId: 'asset-flyer-1',
    startSec: 8,
    durationSec: 6,
    window: { x: 0.1, y: 0.15, width: 0.5, height: 0.4, borderRadiusPx: 12 },
    duckMainAudioDb: -6,
  },
  watermark: {
    assetId: 'asset-watermark-1',
    position: 'bottom-right',
    opacity: 0.8,
    scale: 0.15,
    marginPx: 24,
    animated: false,
  },
  tickers: [
    {
      id: 'sched-1',
      tickerId: 'ticker-1',
      scope: 'main_only',
      startSec: 3,
      endSec: 25,
      position: 'bottom',
      opacity: 0.95,
      zIndex: 10,
    },
  ],
  audioPolicy: {
    sampleRate: 48000,
    normalizeLoudness: true,
    targetLufs: -14,
  },
  attribution: {
    creatorName: 'Studio Slate',
    copyrightNotice: '© 2026 Studio Slate',
    sourceUrl: 'https://example.com',
    embedMetadata: true,
  },
};

describe('Phase 5 render state machine, FFmpeg compiler, presets & API keys', () => {
  beforeEach(() => {
    resetMockStore();
  });

  it('enforces valid render state transitions', () => {
    expect(canTransitionStage('QUEUED', 'PROBING')).toBe(true);
    expect(canTransitionStage('COMPOSITING', 'UPLOADING')).toBe(true);
    expect(canTransitionStage('UPLOADING', 'COMPLETED')).toBe(true);
    expect(canTransitionStage('PROBING', 'FAILED')).toBe(true);
    expect(canTransitionStage('QUEUED', 'COMPLETED')).toBe(false);
    expect(() => assertTransitionStage('COMPLETED', 'QUEUED')).toThrow();
    expect(isTerminalStage('COMPLETED')).toBe(true);
    expect(isTerminalStage('FAILED')).toBe(true);
    expect(isTerminalStage('COMPOSITING')).toBe(false);
  });

  it('compiles FFmpeg filtergraph with trim, transitions, audio ducking, fit/fill, watermark, tickers, loudnorm & poster', () => {
    expect(resolveOutputDimensions('1080p', '16:9')).toEqual({ width: 1920, height: 1080 });
    expect(resolveOutputDimensions('1080p', '9:16')).toEqual({ width: 1080, height: 1920 });
    expect(resolveOutputDimensions('1080p', '1:1')).toEqual({ width: 1080, height: 1080 });

    const plan = compileFfmpegRenderPlan({
      manifest: manifestFixture,
      assetPaths: {
        'asset-intro-1': '/tmp/intro.mp4',
        'asset-main-1': '/tmp/main.mp4',
        'asset-outro-1': '/tmp/outro.mp4',
        'asset-flyer-1': '/tmp/flyer.png',
        'asset-watermark-1': '/tmp/wm.png',
      },
      assetDurations: {
        'asset-intro-1': 4,
        'asset-main-1': 40,
        'asset-outro-1': 5,
      },
      tickerPresets: [
        {
          id: 'ticker-1',
          tenantId: GUEST_TENANT_ID,
          name: 'Breaking',
          itemsJson: ['Headline 1', 'Headline 2: Live'],
          speedPxPerSec: 90,
          position: 'bottom',
          heightPx: 44,
          bgColor: '#0B0D10',
          textColor: '#F3F6FA',
          accentColor: '#06B6D4',
          separator: ' • ',
          loopCount: 0,
        },
      ],
      outputPath: '/tmp/out.mp4',
      posterPath: '/tmp/poster.jpg',
      videoBitrateMbps: 8,
      audioBitrateKbps: 192,
    });

    expect(plan.width).toBe(1080);
    expect(plan.height).toBe(1920);
    expect(plan.filterComplex).toContain('trim=start=2:end=32');
    expect(plan.filterComplex).toContain('crop=1080:1920'); // fill mode
    expect(plan.filterComplex).toContain('xfade=transition=fade');
    expect(plan.filterComplex).toContain('concat=n=2'); // cut remains a cut beside a dissolve
    expect(plan.filterComplex).toContain('fade=t=out'); // fade_to_black
    expect(plan.filterComplex).toContain('volume=0.000'); // muted outro
    expect(plan.filterComplex).toContain("enable='between(t,8.00,14.00)'"); // PiP + ducking
    expect(plan.filterComplex).toContain('colorchannelmixer=aa=0.80'); // watermark
    expect(plan.filterComplex).toContain("drawtext=text='Headline 1 • Headline 2\\: Live'");
    expect(plan.filterComplex).toContain("enable='between(t,4.00,25.00)'");
    expect(plan.filterComplex).toContain('loudnorm=I=-14');
    expect(plan.ffmpegArgs).toContain('artist=Studio Slate');
    expect(plan.ffmpegArgs).toContain('-b:v');
    expect(plan.ffmpegArgs).toContain('8M');
    expect(plan.ffmpegArgs).toContain('-b:a');
    expect(plan.ffmpegArgs).toContain('192k');
    expect(plan.ffmpegArgs).toContain('+faststart');
    expect(plan.posterArgs).toEqual([
      '-y',
      '-ss',
      '12.00',
      '-i',
      '/tmp/out.mp4',
      '-frames:v',
      '1',
      '-q:v',
      '2',
      '/tmp/poster.jpg',
    ]);
  });

  it('estimates output file sizes for export presets', () => {
    const preset = getExportPresetById('standard_1080p')!;
    const size = estimateOutputSizeMb(preset, 60);
    expect(size).toBeGreaterThan(50);
    expect(size).toBeLessThan(80);
  });

  it('generates, hashes, verifies, and scopes ave_... API keys', () => {
    const { plaintext, prefix } = generateApiKeyToken();
    expect(plaintext.startsWith('ave_')).toBe(true);
    expect(prefix).toBe(plaintext.slice(0, 12));

    const hash = hashApiKey(plaintext, 'test-pepper');
    expect(verifyApiKeyHash(plaintext, hash, 'test-pepper')).toBe(true);
    expect(verifyApiKeyHash(`${plaintext}x`, hash, 'test-pepper')).toBe(false);
    expect(hasRequiredScope(['render:write', 'assets:read'], 'render:write')).toBe(true);
    expect(hasRequiredScope(['assets:read'], 'render:write')).toBe(false);
  });

  it('handles idempotent render enqueue, progress polling, cancellation & API key lifecycle', async () => {
    const providers = getDataProviders('mock');

    const first = await providers.renders.enqueue(GUEST_TENANT_ID, {
      projectId: 'project-demo-1',
      idempotencyKey: 'idem-abc-123',
      manifest: manifestFixture,
      preset: 'standard_1080p',
    });
    const duplicate = await providers.renders.enqueue(GUEST_TENANT_ID, {
      projectId: 'project-demo-1',
      idempotencyKey: 'idem-abc-123',
      manifest: manifestFixture,
      preset: 'standard_1080p',
    });
    expect(first.deduplicated).toBe(false);
    expect(duplicate.deduplicated).toBe(true);
    expect(duplicate.job.id).toBe(first.job.id);

    const polled = await providers.renders.getById(GUEST_TENANT_ID, first.job.id);
    expect(polled?.stage).toBe('PROBING');

    const cancelled = await providers.renders.cancel(GUEST_TENANT_ID, first.job.id);
    expect(cancelled?.stage).toBe('FAILED');
    expect(cancelled?.errorCode).toBe('CANCELLED_BY_USER');

    const createdKey = await providers.apiKeys.create(GUEST_TENANT_ID, {
      name: 'Agent Key',
      scopes: ['render:write'],
    });
    expect(createdKey.plaintextToken.startsWith('ave_')).toBe(true);
    const authorized = await requireRenderAccess(
      new Headers({ Authorization: `Bearer ${createdKey.plaintextToken}` }),
    );
    expect(authorized.ok).toBe(true);
    if (authorized.ok) {
      expect(authorized.viaApiKey).toBe(true);
      expect(authorized.session.tenantId).toBe(GUEST_TENANT_ID);
    }

    const readOnlyKey = await providers.apiKeys.create(GUEST_TENANT_ID, {
      name: 'Read-only Agent',
      scopes: ['assets:read'],
    });
    const scopeDenied = await requireRenderAccess(
      new Headers({ Authorization: `Bearer ${readOnlyKey.plaintextToken}` }),
    );
    expect(scopeDenied.ok).toBe(false);
    if (!scopeDenied.ok) expect(scopeDenied.response.status).toBe(403);

    const invalid = await requireRenderAccess(
      new Headers({ Authorization: 'Bearer ave_invalid-token' }),
    );
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.response.status).toBe(401);

    expect(await providers.apiKeys.listByTenant(GUEST_TENANT_ID)).toHaveLength(2);
    expect(await providers.apiKeys.revoke(GUEST_TENANT_ID, createdKey.key.id)).toBe(true);
    expect(await providers.apiKeys.authenticate(createdKey.plaintextToken)).toBeNull();
    expect(await providers.apiKeys.listByTenant(GUEST_TENANT_ID)).toHaveLength(1);
  });

  it('requires an idempotency key and deduplicates render API requests', async () => {
    const request = (headers: Record<string, string>) =>
      new NextRequest('http://localhost/api/renders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          projectId: 'project-demo-1',
          manifest: manifestFixture,
          preset: 'standard_1080p',
        }),
      });

    const missingKey = await createRender(request({}));
    expect(missingKey.status).toBe(400);

    const first = await createRender(request({ 'Idempotency-Key': 'test-render-once' }));
    const firstBody = await first.json();
    expect(first.status).toBe(202);
    expect(firstBody.deduplicated).toBe(false);

    const retry = await createRender(request({ 'Idempotency-Key': 'test-render-once' }));
    const retryBody = await retry.json();
    expect(retry.status).toBe(202);
    expect(retryBody.deduplicated).toBe(true);
    expect(retryBody.jobId).toBe(firstBody.jobId);
  });
});
