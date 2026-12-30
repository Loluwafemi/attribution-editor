<div align="center">
  <img src="public/brand/logo-lockup.svg" alt="Attribution Video Editor logo" width="420" />

  <h3>A web-first, multi-tenant post-production wrapper for attribution-ready video</h3>
  <p>Built for <strong>human creators</strong> and <strong>AI agents</strong> alike.</p>

  <p>
    <img src="https://img.shields.io/badge/status-Phase%206%20%E2%80%94%20hardening-06B6D4" alt="status" />
    <img src="https://img.shields.io/badge/tests-73%20passing-10B981" alt="tests" />
    <img src="https://img.shields.io/badge/license-Unlicensed-8B98A9" alt="license" />
    <img src="https://img.shields.io/badge/DATA__MODE-mock%20%7C%20live-F59E0B" alt="data mode" />
  </p>
</div>

---

## What is this?

**Attribution Video Editor (AVE)** assembles attribution-ready videos — `Intro → Main [PiP Ad-Flyer + Watermark + News Tickers] → Cast/Credits → Outro` — without dragging creators into a full NLE. It ships two interfaces into the **exact same versioned JSON Composition Manifest**:

- A **web studio** (Next.js, Studio Slate dark theme) for human editors: trim/transitions, waveforms, multi-ticker scheduling, Undo/Redo, aspect-ratio presets, and autosave.
- A **REST + MCP-ready API**, authenticated with scoped API keys, so AI agents can drive the exact same render pipeline.

Every render — human- or agent-submitted — runs through one server-side **FFmpeg worker** state machine, so there is a single source of truth for what gets produced.

Read more on the motivation in [`PROJECT_LITERATURE.md`](./PROJECT_LITERATURE.md).

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 15 (App Router) · TypeScript · Tailwind CSS · Zustand (Undo/Redo middleware) |
| Auth & Sync | Google OAuth (`drive.file` scope) for optional two-way Google Drive backup |
| Database | PostgreSQL via Drizzle ORM — `tenants`, `users`, `api_keys`, `assets`, `brand_kits`, `news_tickers`, `projects`, `render_jobs`, `usage_events`, `drive_sync_links` |
| Queue & Workers | Redis (BullMQ) + isolated **FFmpeg** render workers, with exponential-backoff retries |
| Storage | S3-compatible object storage (AWS S3 / Cloudflare R2 / MinIO) via presigned direct uploads |
| Rate limiting | Central `DATA_MODE`-switched limiter — in-memory for `mock`, Redis (`ioredis`) for `live` |
| Testing | Vitest (unit + route-level integration tests against the mock provider) |

---

## Project metrics

*(measured directly from this repository; not aspirational)*

| Metric | Value |
|---|---|
| API routes | 24 |
| PostgreSQL tables | 10 |
| React components | 15 |
| Library/service modules (`src/lib`) | 27 |
| Automated tests | 73 passing across 13 test files |
| TypeScript/TSX source (incl. tests) | ~11,300 lines |
| Render pipeline stages | 6 (`QUEUED → PROBING → NORMALIZING → COMPOSITING → UPLOADING → COMPLETED \| FAILED`) |
| Asset kinds supported | 6 (`main`, `intro`, `cast`, `flyer`, `outro`, `watermark`) |

Run `pnpm test` yourself at any time to reproduce the test metric above.

---

## Screenshots

> The previews below are **illustrative wireframes** generated to match the layout described in [`ui-spec.md`](./ui-spec.md) and the Studio Slate palette — not live screen captures. Swap in real screenshots once the app is deployed (see [`docs/screenshots/`](./docs/screenshots/)).

**Desktop split-view studio** — top bar, Brand Vault + Ticker Library rail, live preview + 5-slot timeline, and the context-sensitive right inspector. The amber strip demonstrates the Phase 6 missing-asset relink banner.

<img src="docs/screenshots/studio-desktop.svg" alt="Desktop studio wireframe" width="900" />

**Mobile tabbed editor** — sticky preview on top, bottom tab bar (`Intro | Main | Flyer/PiP | Tickers | Credits | Outro | Export`).

<img src="docs/screenshots/studio-mobile.svg" alt="Mobile studio wireframe" width="280" />

**JSON / Agent Inspector** — the same Composition Manifest JSON that both the UI and the AI-agent API read and write, with one-click copy and scoped API key creation.

<img src="docs/screenshots/agent-inspector.svg" alt="JSON / Agent Inspector wireframe" width="700" />

---

## Features

| Area | Feature | Status |
|---|---|---|
| **Editor core** | 5-slot assembly timeline (Intro → Main → Cast → Outro) | ✅ |
| | Undo/Redo stack (`Ctrl+Z` / `Ctrl+Shift+Z`) | ✅ |
| | `Space` / `J` / `K` / `L` playback, frame nudge | ✅ |
| | Trim In/Out, magnetic snapping, waveforms | ✅ |
| | Aspect ratio presets (`16:9`, `9:16`, `1:1`) with Fit/Fill | ✅ |
| | Debounced autosave with Saved/Unsaved badge | ✅ |
| **Overlays** | PiP ad-flyer window with audio ducking | ✅ |
| | Watermark (position/opacity/scale) | ✅ |
| | Animated watermark | 🚧 feature-gated (`FEATURE_ANIMATED_WATERMARK`) |
| | Reusable multi-ticker library + time-window scheduling | ✅ |
| | Overlapping same-position tickers | 🚧 feature-gated (`FEATURE_MULTI_TICKER_OVERLAP`, on by default) |
| **Rendering** | Server-side FFmpeg worker (never `ffmpeg.wasm`) | ✅ |
| | Idempotent render enqueue (`Idempotency-Key`) | ✅ |
| | Export presets incl. 4K master | 🚧 4K feature-gated (`FEATURE_4K_EXPORT`) |
| | Retry with exponential backoff on transient failure | ✅ (Phase 6) |
| | Per-tenant active-job cap (`MAX_ACTIVE_JOBS_PER_TENANT`) | ✅ (Phase 6) |
| | Monthly render-minute quota (`tenants.quotaRenderMinutes`) | ✅ (Phase 6) |
| **Multi-tenancy & security** | `tenant_id` scoping on every query + S3 key | ✅ |
| | Defense-in-depth tenant-ownership assertions on reads | ✅ (Phase 6) |
| | Central `DATA_MODE` provider factory (`mock` / `live`) | ✅ |
| | API rate limiting (per-tenant, per-scope buckets) | ✅ (Phase 6) |
| **Dual interface** | REST/OpenAPI + MCP-ready AI-agent API | ✅ |
| | Scoped API keys (`render:write`, `assets:read`, `projects:write`, `tickers:write`) | ✅ |
| | Missing-asset detection + one-click relink flow | ✅ (Phase 6) |
| **Cloud sync** | Google Drive two-way workspace backup (`drive.file`) | ✅ |
| **UX feedback** | Reusable `Modal` / `ConfirmDialog` / `ToastProvider` (no native `alert`/`confirm`) | ✅ |

---

## Getting started

### Prerequisites
- Node.js 20+
- `pnpm` (via Corepack: `corepack enable`)
- For `DATA_MODE=live`: PostgreSQL, Redis, an S3-compatible bucket, and a Google OAuth client

### Quick start (no external services needed)

```bash
pnpm install
cp env.example.md .env.local   # see "Environment" below
pnpm dev
```

With `DATA_MODE=mock` (the default when unset), the app boots straight into a **Guest User** session (`tenant_id: guest-demo`) backed by deterministic fixtures — no database, queue, storage, or Google OAuth required. This is the fastest way to explore the 5-slot editor, Brand Vault, multi-ticker scheduler, and simulated render progress.

### Running against real services (`DATA_MODE=live`)

```bash
# 1. Point DATABASE_URL / REDIS_URL / S3_* / GOOGLE_* at real services, then:
pnpm db:push        # drizzle-kit push — creates the schema in Postgres
pnpm dev             # Next.js app server
pnpm worker:render   # in a second terminal — the FFmpeg render worker
```

### Verification

```bash
pnpm typecheck && pnpm test && pnpm build
```

As of this Phase 6 hardening pass, all three commands pass clean: **73/73 tests**, a clean `tsc --noEmit`, and a successful `next build` (24 routes compiled).

### Manual verification checklist
- [ ] `DATA_MODE=mock`: load the app, confirm the Guest session banner and seeded `project-demo-1` appear with no `.env` configured.
- [ ] Delete a seeded asset (e.g. via `DELETE /api/assets/:id`) and confirm the amber **missing-asset banner** appears with a working **Relink Asset** picker.
- [ ] Toggle `FEATURE_ANIMATED_WATERMARK=true` and confirm a manifest with `watermark.animated: true` is now accepted (403 before the flag is set).
- [ ] Submit more render jobs than `MAX_ACTIVE_JOBS_PER_TENANT` in a row and confirm the `(n+1)`th request returns `429 RENDER_ACTIVE_JOB_CAP`.
- [ ] Hammer `POST /api/renders` more than 20 times/minute for one tenant and confirm `429 RATE_LIMITED` with a `Retry-After` header.
- [ ] `DATA_MODE=live`: confirm `pnpm worker:render` retries a forced FFmpeg failure (stage briefly shows `QUEUED` again) before finally marking the job `FAILED` only once BullMQ attempts are exhausted.

---

## Environment

Full reference lives in [`env.example.md`](./env.example.md). Copy it to `.env.local` and fill in real values before switching to `DATA_MODE=live`.

| Variable | Purpose |
|---|---|
| `DATA_MODE` | `mock` (default, zero external deps) or `live` (real Postgres/Redis/S3/OAuth) |
| `DATABASE_URL` | PostgreSQL connection string |
| `REDIS_URL` | Redis connection string — backs both the render queue and the live-mode rate limiter |
| `S3_*` | Endpoint, region, bucket, and credentials for presigned uploads |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GOOGLE_DRIVE_SCOPES` | Google OAuth + Drive sync (`openid email profile https://www.googleapis.com/auth/drive.file`) |
| `API_KEY_PEPPER` | Server-side pepper used when hashing `ave_...` API keys |
| `TOKEN_ENCRYPTION_KEY` | Encrypts stored Drive OAuth refresh/access tokens at rest |
| `MAX_ACTIVE_JOBS_PER_TENANT` | Per-tenant concurrent render-job cap (Phase 6) |
| `DEFAULT_TARGET_LUFS` | Loudness normalization target (default `-14`) |
| `FEATURE_4K_EXPORT` / `FEATURE_ANIMATED_WATERMARK` / `FEATURE_MULTI_TICKER_OVERLAP` | Monetization feature-flag stubs (Phase 6 gates these centrally; see `src/lib/feature-flags.ts`) |

---

## Architecture

Full detail in [`architecture.md`](./architecture.md) and the API contract in [`api-contract.md`](./api-contract.md).

```text
[ Human Creator (Web UI) ]      [ AI Agent / Automation (REST / MCP) ]
            │                                  │
            └───────────────┬──────────────────┘
                             ▼
             [ Next.js App Server + API Layer ]
               • Google OAuth + drive.file · Scoped API Keys (ave_...)
               • Manifest Validator (manifest.schema.json)
               • Tenant-Scope Guard + defense-in-depth ownership assertions
               • Rate limiter (per-tenant, per-scope buckets)
               • Data Provider Factory  —  switch (DATA_MODE)
                  │          │             │
                  ▼          ▼             ▼
           [ PostgreSQL ] [ Redis Queue ] [ S3 / R2 / MinIO ]
                  │          │             ▲
                  │          ▼             │
                  │   [ FFmpeg Worker(s) ]─┘
                  │     • Probe, Waveform & Thumbnail
                  │     • Trim, Normalize & Aspect Ratio Fit/Fill
                  │     • Composite (Transitions + PiP Flyer + Watermark + Timed Tickers)
                  │     • Retry w/ exponential backoff · usage_events ledger on completion
                  │
                  ▼
        [ Google Drive Workspace Sync (Optional) ]
          • User's isolated app folder via drive.file
```

**Render pipeline state machine:** `QUEUED → PROBING → NORMALIZING → COMPOSITING → UPLOADING → COMPLETED | FAILED`, with a Phase 6 addition: any non-terminal stage can transition back to `QUEUED` when BullMQ still has retry attempts left, so the UI never shows a false permanent `FAILED` mid-retry.

**Multi-tenancy:** every table and every S3 key (`tenants/{tenant_id}/...`) is scoped by `tenant_id`. Phase 6 adds a second layer — `assertOwnedByTenant` / `assertAllOwnedByTenant` in [`src/db/tenant-scope.ts`](./src/db/tenant-scope.ts) — that re-verifies every row returned by a live-mode query actually belongs to the requesting tenant, so a future query missing its `tenant_id` predicate fails loudly instead of leaking data.

---

## Future features

The following are deliberately **stubbed, not built**, so the core assembly flow stays free and uncluttered (see `PROJECT_LITERATURE.md` §2):

- Animated watermark rendering in the FFmpeg filtergraph (today the `FEATURE_ANIMATED_WATERMARK` flag only gates manifest *acceptance*; the compositor still treats all watermarks as static)
- PiP ad-flyer **templates** (beyond the single configurable window)
- CSV/JSON-driven auto-generated scrolling credits
- True 4K FFmpeg export path (today `FEATURE_4K_EXPORT` gates the *preset*, not a GPU-accelerated encode path)
- High-concurrency API batch rendering for large AI-agent workloads
- A distributed (multi-instance) view of the render queue dashboard, beyond today's per-job polling
- Billing/plan-tier automation on top of the now-populated `usage_events` ledger

---

<div align="center">
  <br/>
  <img src="public/brand/logo-large.svg" alt="Attribution Video Editor" width="720" />
</div>
