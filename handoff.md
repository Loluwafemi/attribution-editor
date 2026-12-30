# Handoff Log

## Documentation Update — Phase 7 Preparation
- **Status:** Phase 7 prompt and supporting architecture/product instructions are prepared; Phase 7 implementation has not started.
- **Files updated:** `Prompt.md`, `AGENTS.md`, `CLAUDE.md`, `.github/copilot-instructions.md`, `PROJECT_LITERATURE.md`, `architecture.md`, `ui-spec.md`, `api-contract.md`, and `handoff.md`.
- **Environment variables added:** None. Add and document Stripe and credit configuration only alongside the implementation that consumes it.
- **Decisions recorded:** Compute credits are metered independently of video duration; plans are Free, Basic, Premium, Max, and Pro; Stripe is the live subscription provider; prices, signup grants, and credit allowances must be configured rather than invented.
- **Known limitation:** This update is documentation-only. Billing, credit metering, plan UI, and live Stripe integration are not implemented or verified.
- **Next entry point:** After approval, execute the `Phase 7 — Creator Credits, Plans & Billing` prompt in `Prompt.md`.

## Current Status
- **Active Phase:** Phase 6 implementation complete; Phase 7 prompt/documentation prepared but implementation not started. Live-service integration verification remains pending (no reachable Postgres/Redis/S3 in this workspace).
- **Last Agent:** Phase 6 — Tenant Isolation Verification, Missing-Asset Relink, Rate Limits, Feature-Flag Gating, Render Quotas/Retry Policy, Smoke Tests & Production README
- **Build Status:** PASS (`pnpm typecheck`, `pnpm test`, `pnpm build`; 73/73 tests passed, 24 routes compiled). Live service integration (Postgres/Redis/S3/OAuth) is not available in this workspace and has not been exercised end-to-end.

## Completed Work
- **Repo Hygiene Pass (post-Phase 6):** Moved governance/spec docs that had been committed under `upload/` to their correct locations — `CLAUDE.md`, `AGENTS.md`, `architecture.md`, `ui-spec.md`, `api-contract.md`, `PROJECT_LITERATURE.md`, `Prompt.md`, and `handoff.md` to repo root; `github.copilot-instructions.md` to `.github/copilot-instructions.md` (the path GitHub Copilot actually reads); `env.example.md` to `.env.example`. Removed the stray duplicate `upload/manifest.schema.json.md` (the real schema already lives at root as `manifest.schema.json`). Fixed the README quick-start command, which referenced the old `env.example.md` path and would have failed for a new clone. Untracked the previously-committed `tsconfig.tsbuildinfo` build artifact and hardened `.gitignore` to exclude `.env*`, `*.tsbuildinfo`, `coverage/`, and `dist/`. Verified via GitHub code search that no application source, `Dockerfile.worker`, `docker-compose.worker.yml`, or `.github/workflows/ci.yml` referenced the old `upload/...` paths, so this move does not require any source changes. **Not independently re-run from this pass** (no local shell access to this repository checkout) — re-run `pnpm typecheck && pnpm test && pnpm build` in CI/locally to confirm the existing 73/73 pass still holds after the move.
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

- **Phase 6:**
  - **Feature-flag gating (stubs → enforced):** added `src/lib/feature-flags.ts` as the single source of truth for `FEATURE_4K_EXPORT` / `FEATURE_ANIMATED_WATERMARK` / `FEATURE_MULTI_TICKER_OVERLAP`. `assertManifestFeatureGates()` is now called from both `PATCH /api/projects/[id]/manifest` and `POST /api/renders` (403 `FEATURE_GATED` on violation), so the UI and the AI-agent API share one gate. `src/lib/render/presets.ts#isPresetEnabled` now delegates to this registry instead of its own one-off env check.
  - **Tenant isolation verification checks:** added `assertOwnedByTenant` / `assertAllOwnedByTenant` (`src/db/tenant-scope.ts`) — a defense-in-depth re-check, independent of the `WHERE tenant_id = ...` predicate, that throws `TenantIsolationError` if a query ever returns a row for another tenant. Wired into `live.ts`'s `assets.listByTenant`, `brandKits.listByTenant`, `tickers.listByTenant`, `projects.getById`, `renders.listByProject`, and `renders.getById`.
  - **Missing-asset relink flow:** `src/lib/missing-assets.ts` (pure `findManifestAssetRefs` / `findMissingAssetRefs` / `applyAssetRelink`), a new `GET /api/projects/[id]/missing-assets` route, and a `MissingAssetBanner.tsx` component wired into `StudioShell` (amber banner + per-slot replacement picker, using the existing `assignSlotAsset` / `updatePipFlyer` / `updateWatermark` store mutators and `ToastProvider`, per `ui-spec.md` §5).
  - **Rate limits:** `src/lib/rate-limit.ts` — a central `DATA_MODE`-switched limiter (in-memory fixed window for `mock`; Redis `INCR`+`PEXPIRE` fixed window via `ioredis` for `live`, failing open on a Redis error). Wired into `requireSession()` / `requireScopedAccess()` in `src/lib/auth/request.ts`, keyed by `(bucket, tenantId)`, returning `429 RATE_LIMITED` with a `Retry-After` header. Per-scope buckets defined in `RATE_LIMIT_RULES` (e.g. `render:write` 20/min, `uploads:presign` 60/min, `api-keys:write` 10/min). `resetMockStore()` now also resets the in-memory limiter so unrelated tests don't bleed into each other.
  - **Render quotas:** `src/lib/render/quota.ts` — per-tenant active-job cap (`MAX_ACTIVE_JOBS_PER_TENANT`, counts non-terminal stages) and a monthly render-minutes quota against `tenants.quotaRenderMinutes`, both enforced in `renders.enqueue` (mock + live) and surfaced as `429` with `RENDER_ACTIVE_JOB_CAP` / `RENDER_MONTHLY_MINUTES_EXCEEDED` codes from `POST /api/renders`. The previously-unused `usage_events` ledger is now actually populated: `render-worker.ts` inserts a `render_completed` row (minutes) whenever a job completes.
  - **Retry / recovery policy:** `RENDER_JOB_DEFAULT_OPTIONS` in `src/lib/render/queue.ts` now sets `attempts: 3` with exponential backoff (was `attempts: 1`). `src/lib/render/state-machine.ts` now allows any non-terminal stage to transition back to `QUEUED` (a requeue-for-retry), so the DB never shows a false permanent `FAILED` while BullMQ still has a backoff retry pending. `render-worker.ts` was updated end-to-end: `processRenderJob` accepts a `willRetry` option and resets to `QUEUED` instead of `FAILED` when attempts remain; the top-level `worker.on('failed', ...)` handler only force-fails the DB row once BullMQ has exhausted all attempts, so it no longer clobbers a pending-retry `QUEUED` reset.
  - **Smoke tests:** `tests/phase6-smoke.test.ts` exercises the real route handlers together — missing-asset detection → relink via the manifest PATCH route, the `FEATURE_GATED` 403 path, the active-job-cap 429 path, and the rate-limit 429 path — plus `tests/feature-flags.test.ts`, `tests/tenant-isolation.test.ts`, `tests/missing-assets.test.ts`, and `tests/rate-limit.test.ts` as focused unit suites. Total suite: **73/73 passing across 13 files** (was 35 at end of Phase 5).
  - **Production README:** full rewrite of `README.md` — logo (SVG lockup + large closing logo under `public/brand/`), tech-stack table, real codebase metrics (routes/tables/components/tests/LOC), illustrative UI wireframes under `docs/screenshots/` (clearly labeled as wireframes, not live captures — no browser/screenshot tooling is available in this environment), a features table, setup/quick-start, environment variable reference, architecture diagram, and a "Future features" section listing what remains deliberately stubbed.

## Environment Variables Added
- `ioredis` was added as a new **npm dependency** (not an env var) — it backs the live-mode rate limiter, reusing the existing `REDIS_URL`/`getRedisConnectionOptions()` configuration. No new environment variables were introduced in Phase 6; `MAX_ACTIVE_JOBS_PER_TENANT` (already documented in `env.example.md`) is now actually read and enforced. The Repo Hygiene Pass above introduces no new environment variables either — it only relocates `.env.example` itself.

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

## Key Files Created / Updated (Phase 6)
- `src/lib/feature-flags.ts` (new), `src/lib/render/presets.ts`
- `src/db/tenant-scope.ts`, `src/lib/providers/live.ts`, `src/lib/providers/mock.ts`
- `src/lib/missing-assets.ts` (new), `src/app/api/projects/[id]/missing-assets/route.ts` (new)
- `src/components/studio/MissingAssetBanner.tsx` (new), `src/components/studio/StudioShell.tsx`
- `src/lib/rate-limit.ts` (new), `src/lib/auth/request.ts`, `src/app/api/assets/presign/route.ts`, `src/app/api/api-keys/route.ts`
- `src/lib/render/quota.ts` (new), `src/lib/render/queue.ts`, `src/lib/render/state-machine.ts`, `src/worker/render-worker.ts`
- `src/app/api/projects/[id]/manifest/route.ts`, `src/app/api/renders/route.ts`, `src/app/api/feature-flags/route.ts` (new)
- `package.json`, `pnpm-lock.yaml` (`ioredis`)
- `tests/feature-flags.test.ts`, `tests/tenant-isolation.test.ts`, `tests/missing-assets.test.ts`, `tests/rate-limit.test.ts`, `tests/phase6-smoke.test.ts` (all new)
- `README.md` (full rewrite), `public/brand/logo-mark.svg`, `public/brand/logo-lockup.svg`, `public/brand/logo-large.svg` (new), `docs/screenshots/studio-desktop.svg`, `docs/screenshots/studio-mobile.svg`, `docs/screenshots/agent-inspector.svg` (new)
- `handoff.md`

## Key Files Created / Updated (Repo Hygiene Pass)
- `CLAUDE.md`, `AGENTS.md`, `architecture.md`, `ui-spec.md`, `api-contract.md`, `PROJECT_LITERATURE.md`, `Prompt.md`, `handoff.md` (all moved from `upload/` to repo root)
- `.github/copilot-instructions.md` (moved from `upload/github.copilot-instructions.md`)
- `.env.example` (moved from `upload/env.example.md`)
- `README.md` (quick-start command and env reference link fixed)
- `.gitignore` (hardened: `.env*`, `*.tsbuildinfo`, `coverage/`, `dist/`)
- Removed: `upload/` (entire directory, including the duplicate `upload/manifest.schema.json.md`), `tsconfig.tsbuildinfo` (untracked)

## Known Issues / Blockers
- Live render execution has not been exercised end-to-end in this environment; Redis, PostgreSQL, and S3-compatible storage must be configured in `.env`. Run `pnpm worker:render` or `docker compose -f docker-compose.worker.yml up --build` with `DATA_MODE=live`.
- The monthly render-minutes quota and the `usage_events` write-on-completion only run in `live` mode (they query/write via Drizzle+Postgres); `mock` mode only enforces the active-job cap. This mirrors the existing split where `RenderQueueUnavailableError` is also live-only.
- `FEATURE_ANIMATED_WATERMARK` and `FEATURE_4K_EXPORT` gate manifest/preset *acceptance* only — the FFmpeg compositor itself still treats all watermarks as static and has no dedicated 4K encode path. This matches the "stubbed for MVP" intent in `PROJECT_LITERATURE.md` §2 but is worth flagging explicitly for whoever builds the real encode path later.
- Screenshots in the new README are labeled, intentionally honest wireframes (SVG), not real captures — no browser/screenshot automation is available in this sandbox. Replace `docs/screenshots/*.svg` with real captures once the app is deployed somewhere reachable.
- BullMQ 6.9.3 (the pinned version here) has no `Job#discard()` / `UnrecoverableError` escape hatch, so a user-cancelled render may still consume its remaining configured retry attempts before BullMQ stops retrying — each such retry is a cheap no-op (the worker's top-of-function guard returns immediately once the DB row is `FAILED` with `CANCELLED_BY_USER`), but it's not instant. Worth revisiting on a BullMQ upgrade.

## Next Entry Point
- Re-run `pnpm typecheck && pnpm test && pnpm build` after the Repo Hygiene Pass to confirm the 73/73 test pass still holds post-move (expected: yes, since no source paths changed).
- Real live-service smoke testing: stand up Postgres/Redis/S3/Google OAuth (or `docker-compose.worker.yml`) and run through the Phase 6 manual verification checklist in `README.md` against `DATA_MODE=live`, including a forced FFmpeg failure to confirm the retry→requeue→eventual-FAILED path end-to-end with a real BullMQ/Redis backend.
- Replace the illustrative wireframe screenshots in `docs/screenshots/` with real captures of the deployed app.
- Consider implementing the still-stubbed encode-side features called out above (animated watermark compositing, a real 4K encode path) if/when they move out of "stubbed" status.
