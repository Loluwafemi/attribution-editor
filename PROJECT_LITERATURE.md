# Project Literature — Attribution Video Editor

## 1. Problem Statement
As AI-generated videos and animations flood the internet, creators routinely publish raw outputs without intros, watermarks, cast/credit rolls, attribution tickers, or trademarked outros. This makes content easy to steal without attribution and leaves audiences unaware of the original creator. Traditional NLEs (Premiere, DaVinci, CapCut) are overly complex for this repetitive post-production step.

## 2. Solution & Vision
**Attribution Video Editor** is a web-first, multi-tenant **post-production wrapper** designed for both **human creators** and **AI agents**. It pairs a deterministic **5-slot assembly pipeline** and **customizable multi-ticker scheduler** with essential editor ergonomics (Undo/Redo, Trim In/Out, Waveforms, Aspect Ratio Presets, Transitions, Autosave, and Keyboard Shortcuts) so creators stay inside one self-sufficient tool.

### Monetization Philosophy (Non-Blocking)
- **Signup Credits:** New accounts receive a configurable, one-time compute-credit grant. Credits are consumed by measured render compute, not video duration.
- **Paid Plans:** Basic, Premium, Max, and Pro plans include configurable monthly compute credits and feature/concurrency entitlements. Prices and credit allowances are launch configuration, not hardcoded assumptions.
- **No Surprise Overages:** Estimate and reserve credits before enqueue, reconcile against measured worker usage, and prevent new renders when the tenant cannot cover the reservation. Do not charge overages automatically.
- **Billing Provider:** Stripe is the live subscription provider for checkout, customer billing management, and verified subscription webhooks. Mock mode must remain deterministic and make no external billing calls.
- **Feature-Gated Upgrades (Stubbed for MVP):** Animated watermarks, multi-ticker overlapping schedules & custom ticker themes, PiP ad-flyer templates, CSV/JSON auto-generated scrolling credits, 4K export, high-concurrency API batch rendering.

## 3. Asset Types & Overlays
1. **Main Video (`main`):** Primary content/movie/AI animation.
2. **Intro / Trademark Screen (`intro`):** Short opening bumper (e.g., studio/Netflix-style entry).
3. **Cast Screen (`cast`):** Cast/creator attribution screen or roll.
4. **Ad Flyer with Movie Window (`flyer`):** Promotional graphic with a Picture-in-Picture (PiP) cutout window displaying the main video while playing.
5. **Outro / End Screen (`outro`):** Short templated closing bumper/trademark video.
6. **Watermark (`watermark`):** Persistent creator/brand logo overlay with configurable position and opacity.
7. **News Tickers (`news_tickers`):** Reusable scrolling headline/attribution strips. Users can create multiple tickers, pick which ones appear in a project, and schedule exact time windows (`startSec`–`endSec`) and screen placement.

## 4. Essential Self-Sufficient Editor Features
- **Timeline Ergonomics:** Frame-accurate scrubbing, `Space`/`J`/`K`/`L` playback, Trim In/Out, magnetic snapping, timeline zoom, markers, and Undo/Redo (`Ctrl+Z` / `Ctrl+Shift+Z`).
- **Audio Controls:** Visual audio waveforms per slot, per-slot volume/mute/fade-in/fade-out, and live audio-ducking preview during PiP flyer segments.
- **Visual Polish:** Aspect ratio switcher (`16:9`, `9:16`, `1:1`) with Fit/Fill + safe-zone guides, simple slot transitions (`cut`, `cross_dissolve`, `fade_to_black`), and a poster/thumbnail frame picker.
- **Session Safety:** Debounced autosave with `Saved`/`Unsaved` badge, missing-asset relink alerts, one-click export presets (`YouTube 1080p`, `Shorts/Reels 9:16`, `4K Master`), and `?` keyboard shortcuts modal.

## 5. Core Architectural Decisions
| Area | Decision | Rationale |
| :--- | :--- | :--- |
| **Platform** | Web-first | Zero-friction onboarding for humans + native API/MCP integration for AI agents. |
| **Backend** | Cloud-hosted workers | Reliable 24/7 rendering, stable TLS/webhooks, no personal device downtime. |
| **Tenancy** | Logical multi-tenancy | Row-level `tenant_id` scoping + bucket prefixes (`tenants/{tenant_id}/...`) for isolated Brand Vaults, tickers, quotas, and API keys. |
| **UI Pattern** | Preset Assembly Timeline | Simple 5-slot pipeline (`Intro → Main [PiP + Watermark + Tickers] → Cast/Credits → Outro`) with essential NLE ergonomics and no bloat. |
| **Backup/Sync** | Google Drive Sync | Uses `drive.file` scope so users safely mirror manifests, Brand Vault assets, tickers, and exports in their own Google Drive app folder. |

## 6. Tech Stack
- **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS, Zustand (with Undo/Redo history middleware).
- **Auth & Cloud Sync:** Google OAuth (Auth.js / NextAuth) with `drive.file` scope.
- **Database:** PostgreSQL (`tenants`, `users`, `api_keys`, `assets`, `brand_kits`, `news_tickers`, `projects`, `render_jobs`, `usage_events`, `drive_sync_links`).
- **Queue & Workers:** Redis (BullMQ/Celery) + isolated **FFmpeg** render workers.
- **Storage:** S3-compatible object storage (Cloudflare R2 / MinIO / AWS S3) via presigned direct uploads.

## 7. Phased Roadmap
1. **Phase 1 — Foundation, Auth & DB:** Repo setup, `.env.example`, PostgreSQL schema (including `news_tickers`), Google OAuth + tenant provisioning, `handoff.md`.
2. **Phase 2 — Responsive UI & Feedback:** Studio Slate theme, responsive shell, `Modal`, `ConfirmDialog`, `ToastProvider`, `?` shortcuts modal.
3. **Phase 3 — Uploads, Brand Vault, Tickers & Drive Sync:** Presigned S3 uploads for all 6 asset kinds, waveform extraction hook, Brand Kit & multi-ticker CRUD, Google Drive workspace sync.
4. **Phase 4 — Assembly Timeline & Manifest:** 5-slot editor with Trim In/Out, snapping, waveforms, Undo/Redo, autosave, aspect ratio switcher, PiP Flyer calibrator, Watermark safe-zone preview, multi-ticker scheduler, transitions, JSON/Agent Inspector modal.
5. **Phase 5 — Queue, FFmpeg Worker & Agent API:** Redis worker state machine, FFmpeg filtergraph compiler (trim, transitions, audio fades/ducking, aspect ratio fit/fill, timed scrolling tickers, poster frame), idempotent REST/OpenAPI endpoints + API keys, export presets, live progress toasts.
6. **Phase 6 — Hardening & Handoff:** Tenant isolation checks, missing-asset relink flow, rate limits, feature-flag stubs, smoke tests, production `README.md`.
7. **Phase 7 — Creator Credits, Plans & Billing:** Compute-cost metering and idempotent credit ledger; configurable signup and plan grants; Stripe subscription lifecycle; creator-facing Usage & Billing pages and pre-render estimates; mock/live billing providers; tests and production documentation.
