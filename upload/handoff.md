# Handoff Log

## Current Status
- **Active Phase:** Phase 5 implementation complete; live-service integration verification remains pending.
- **Last Agent:** Phase 5 — Redis/BullMQ Render Queue, FFmpeg Worker, Scoped API Keys & Export Flow
- **Build Status:** PASS (`pnpm typecheck`, `pnpm test`, `pnpm build`; 35/35 tests passed; worker Docker image builds). Live service integration is not available in this workspace.

## Completed Work
- **Phase 1:** Next.js 15 App Router scaffold, Drizzle PostgreSQL schema (10 tables with indexed `tenant_id`, `news_tickers`, `assets.waveform_key`, `render_jobs.poster_key`), `manifest.schema.json` validator, central `switch (process.env.DATA_MODE)` factory (`mock` Guest `guest-demo` | `live`), Google OAuth (`openid email profile https://www.googleapis.com/auth/drive.file`), AES-256-GCM encryption, and idempotent tenant provisioning.
- **Phase 2:** Studio Slate theme tokens, `lucide-react`, reusable `Modal` / `ConfirmDialog` / `ToastProvider`, `KeyboardShortcutsModal` (`?`), responsive `StudioShell`.
- **Phase 3:** Presigned S3 direct uploads for all 6 asset kinds (`/api/assets/*`), waveform extraction hook, Brand Kit CRUD (`/api/brand-kits`), reusable multi-ticker CRUD (`/api/tickers/*` + `TickerBuilderModal`), and Google Drive workspace sync (`/api/drive/*` + `DriveSyncModal`).
- **Phase 4:**
  - Installed `zustand` (`useEditorStore.ts`) with full Undo/Redo history stack (`MAX_HISTORY = 50`), slot/audio/transition/PiP/watermark/ticker/output mutations, playhead transport state, snap toggle, and autosave status.
  - Added pure timeline math helpers (`src/lib/timeline.ts`): `clampTrimBounds`, `snapTimeSec`, `computeSlotSegments`, `formatTimecode`, `clampNormalizedWindow`.
  - Extended `DataProviders.projects` with `saveManifest()` and added `GET /api/projects/[id]` + `PATCH /api/projects/[id]/manifest` conforming to `manifest.schema.json`.
  - Built `PreviewStage.tsx` (aspect ratio switcher `16:9`/`9:16`/`1:1`, safe-zone guides, draggable PiP Flyer calibrator, Watermark safe-zone preview, live ticker overlay, `Space`/`J`/`K`/`L`/`←`/`→` transport bar).
  - Built `TimelineDock.tsx` (5-slot assembly timeline with audio waveforms, Trim In/Out handles, magnetic snapping, zoom, transition badges, playhead scrubbing, and multi-ticker Schedule Track with overlap warnings).
  - Built `SlotInspector.tsx` (per-slot asset/trim/volume/mute/fade/transition controls, PiP geometry & audio ducking, Watermark anchor/opacity/scale, scheduled ticker editing + `ConfirmDialog` removal, Poster frame picker).
  - Built `JsonInspectorModal.tsx` (editable `CompositionManifestV1` JSON with live Zod validation, one-click copy, and `ConfirmDialog` overwrite guard).
  - Wired debounced autosave (800ms) and global shortcuts into `StudioShell.tsx` and hydrated initial manifest from `src/app/page.tsx`.
  - Added Phase 4 Vitest suite (`tests/phase4.test.ts`).
- **Phase 5:**
  - Added BullMQ render queue using `REDIS_URL`; live enqueues persist tenant-scoped job snapshots, use a tenant/idempotency unique key, and explicitly fail jobs when Redis enqueueing is unavailable.
  - Added a standalone `pnpm worker:render` consumer. It loads tenant-owned inputs from S3, probes video durations, compiles and runs FFmpeg with timeout/cancellation handling, extracts poster frames, uploads tenant-prefixed artifacts, and persists lifecycle/progress to PostgreSQL.
  - Added a non-root worker image and Compose profile with FFmpeg/ffprobe, read-only root filesystem, dropped Linux capabilities, process limit, and CPU/memory bounds.
  - Completed FFmpeg output settings for preset bitrates, mixed cut/dissolve transitions, ticker scope/z-order, audio format normalization, ticker-value validation, and poster frame extraction.
  - Added tenant-scoped artifact download redirects using expiring S3 URLs; render endpoints require an idempotency key and validate project ownership and export preset.
  - Added Bearer `ave_...` API key verification, expiry/revocation handling, last-used timestamps, and scope checks for assets, projects, tickers, and render endpoints. Live mode now requires `API_KEY_PEPPER`.
  - Added render status/download handling and visible retry feedback to the export modal; mock mode continues to simulate progress without materializing artifacts.
  - Added Phase 5 route/compiler/key tests to `tests/phase5.test.ts`.

## Environment Variables Added
- None. Phase 5 uses existing `REDIS_URL`, `API_KEY_PEPPER`, S3, FFmpeg, and worker configuration values; `API_KEY_PEPPER` is now required for production/live key operations.

## Key Files Created / Updated (Phase 4)
- `package.json` (`zustand`)
- `src/lib/timeline.ts`, `src/store/useEditorStore.ts`
- `src/lib/providers/types.ts`, `src/lib/providers/mock.ts`, `src/lib/providers/live.ts`
- `src/app/api/projects/[id]/route.ts`, `src/app/api/projects/[id]/manifest/route.ts`
- `src/components/studio/PreviewStage.tsx`, `src/components/studio/TimelineDock.tsx`, `src/components/studio/SlotInspector.tsx`, `src/components/studio/JsonInspectorModal.tsx`, `src/components/studio/StudioShell.tsx`, `src/app/page.tsx`
- `tests/phase4.test.ts`, `handoff.md`

## Key Files Created / Updated (Phase 5)
- `package.json`, `pnpm-lock.yaml` (BullMQ, `tsx`, and `worker:render` script)
- `src/lib/render/queue.ts`, `src/worker/render-worker.ts`
- `src/lib/render/ffmpeg-compiler.ts`
- `src/lib/storage/s3.ts`
- `src/lib/auth/api-keys.ts`, `src/lib/auth/request.ts`
- `src/lib/providers/types.ts`, `src/lib/providers/mock.ts`, `src/lib/providers/live.ts`
- `src/app/api/renders/route.ts`, `src/app/api/renders/[jobId]/route.ts`, `src/app/api/renders/[jobId]/cancel/route.ts`
- `src/app/api/assets/route.ts`, `src/app/api/projects/[id]/route.ts`, `src/app/api/projects/[id]/manifest/route.ts`, `src/app/api/tickers/route.ts`, `src/app/api/tickers/[id]/route.ts`
- `src/components/studio/ExportModal.tsx`, `tests/phase5.test.ts`
- `Dockerfile.worker`, `docker-compose.worker.yml`, `.dockerignore`
- `next.config.ts`, `handoff.md` (relative link to the tracked handoff content)
- `upload/api-contract.md`, `upload/env.example.md`, `upload/handoff.md`

## Known Issues / Blockers
- Live render execution has not been exercised end-to-end in this environment; Redis, PostgreSQL, and S3-compatible storage must be configured in `.env`.
- Run `pnpm worker:render` or `docker compose -f docker-compose.worker.yml up --build` with `DATA_MODE=live`.

## Next Entry Point
- Begin Phase 6 hardening: render quotas, retries/recovery policy, real live-service smoke testing, and remaining production hardening.
