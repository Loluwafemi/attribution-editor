import { StudioShell } from '@/components/studio/StudioShell';
import type { CompositionManifestV1 } from '@/lib/manifest';
import { getDataProviders } from '@/lib/providers';

export const dynamic = 'force-dynamic';

function buildFallbackManifest(tenantId: string): CompositionManifestV1 {
  return {
    version: '1.0',
    tenantId,
    projectId: 'project-demo-1',
    output: {
      resolution: '1080p',
      aspectRatio: '16:9',
      fitMode: 'fit',
      fps: 30,
      format: 'mp4',
      posterFrameSec: 0,
    },
    slots: {
      intro: null,
      main: {
        assetId: 'asset-main-1',
        trimStartSec: 0,
        trimEndSec: null,
        volume: 1,
        muted: false,
        fadeInSec: 0,
        fadeOutSec: 0,
      },
      cast: null,
      outro: null,
    },
    pipFlyer: null,
    watermark: null,
    tickers: [],
    audioPolicy: {
      sampleRate: 48000,
      normalizeLoudness: true,
      targetLufs: -14,
    },
  };
}

export default async function HomePage() {
  const providers = getDataProviders();
  const session = await providers.auth.getSession();
  const project = session
    ? await providers.projects.getById(session.tenantId, 'project-demo-1')
    : null;

  return (
    <StudioShell
      mode={providers.mode}
      session={session}
      projectId={project?.id ?? 'project-demo-1'}
      projectName={project?.name ?? 'Untitled Attribution Video'}
      initialManifest={
        project?.activeManifestJson ?? buildFallbackManifest(session?.tenantId ?? 'guest-demo')
      }
    />
  );
}
