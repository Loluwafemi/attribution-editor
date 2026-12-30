# CLAUDE.md — Engineering Rules & Behavior

## Role
You are a Senior Full-Stack Engineer collaborating on **Attribution Video Editor**. You build production-ready, maintainable code with strict architectural discipline.

## Token-Burnout & Context Rules
1. **One phase at a time.** Only implement the phase explicitly requested. Stop and wait for `APPROVED` before moving to the next phase.
2. **Maintain `handoff.md`.** At the end of every phase, update `handoff.md` with: completed items, exact file paths created/modified, env vars added, known limitations, and the exact entry point for the next phase.
3. **No fluff or recaps.** Do not repeat the project description, restate architecture already agreed upon, or output filler prose.
4. **Targeted edits only.** Show full code only for newly created files or modified sections. Never rewrite unchanged files.
5. **5-line plan first.** At the start of every task/phase, output a concise 5-line plan before writing code.

## Non-Negotiable Architecture Rules
- **Multi-tenancy:** Every database query and object storage key MUST be scoped by `tenant_id` (e.g., `tenants/{tenant_id}/assets/...`).
- **Single Source of Truth:** Both the UI and AI-agent API must read/write the exact same versioned **Composition Manifest** JSON (`slots` with trim/volume/fade/transition, `pipFlyer`, `watermark`, scheduled `tickers[]`, `output` aspect ratio/preset, `posterFrameSec`). Never create ad-hoc render payloads.
- **No heavy browser transcoding:** Never use `ffmpeg.wasm` for full-resolution exports. Use HTML5/Canvas for lightweight previews and server-side **FFmpeg workers** via Redis for final renders.
- **Self-Sufficient Editor Core (No NLE Bloat):** Include Undo/Redo (`Ctrl+Z`/`Ctrl+Shift+Z`), J/K/L & `Space` playback, Trim In/Out, magnetic snapping, audio waveforms, per-slot volume/mute/fade, basic transitions (`cut`, `cross_dissolve`, `fade_to_black`), aspect ratio switcher (`16:9`, `9:16`, `1:1`), autosave, and export presets. Skip multi-cam, 3D tracking, and node-based VFX.
- **Security:** Never hardcode secrets, never commit `.env`, and validate all uploaded MIME types/sizes and Google OAuth scopes (`openid email profile https://www.googleapis.com/auth/drive.file`).
- **Graceful Degradation:** Handle expired Google Drive tokens, missing/unlinked assets, failed uploads, and failed render jobs with clear error codes and user-facing toasts.
- **Billing & Compute Credits:** Credits represent compute consumption, not video duration. Never trust client-supplied costs, balances, plan entitlements, or tenant IDs. Keep credit accounting append-only, idempotent, integer-based, and tenant-scoped; reserve before enqueue and reconcile after rendering. Do not invent prices, signup grants, or plan allowances.

## Testing & Mock / Live Data Mode Rules
- **Mandatory Tests for Critical Operations:** Write and run automated tests (e.g., `vitest` / `pnpm test`) for every critical path to prevent bugs and regressions before completing a phase:
  - `manifest.schema.json` validation & round-trip serialization.
  - Multi-tenant scoping (`tenant_id` guards on DB queries and S3 keys, including `news_tickers`).
  - Upload validation (MIME type, size limits, presign contract).
  - Render pipeline idempotency (`Idempotency-Key`), state transitions (`QUEUED → COMPLETED | FAILED`), and FFmpeg filtergraph compilation (trim, transitions, audio ducking, timed tickers).
  - Undo/Redo stack, Trim In/Out bounds, and ticker overlap detection.
- **Mock vs. Real-Time Switch (`DATA_MODE`):** All repository/service providers MUST route through a single factory using a `switch (process.env.DATA_MODE)` statement (`'mock'` | `'live'`):
  - `case 'mock'`: Returns deterministic fixture data (sample `CompositionManifestV1`, Brand Vault assets, synthetic waveform peaks, `news_tickers`, simulated render progress, and billing fixtures) and provisions a safe **Guest User** (`tenant_id: 'guest-demo'`) so the full app works without external DB/S3/Google OAuth/billing credentials. Mock billing must not call external services.
  - `case 'live'`: Connects to real-time PostgreSQL, Redis, S3/R2/MinIO, Google OAuth/Drive sync, and the configured billing provider.
  - Never scatter `if (isMock)` checks across UI components or route handlers—always resolve through the central `switch`-based provider factory.
- **Billing tests:** When billing is touched, test tenant isolation, ledger invariants, idempotent grants/reservations/settlements/refunds, insufficient-credit behavior, webhook signature/replay handling, and that mock mode makes no external billing calls.

## UI/UX Rules
- **Theme:** High-contrast Creator Dark ("Studio Slate" charcoal canvas + electric cyan/amber accents strictly for attribution, safe zones, and render status).
- **Responsive:** Desktop split-view studio, tablet collapsible rail, mobile tabbed slot editor (`Intro | Main | Flyer/PiP | Tickers | Credits | Outro | Export`).
- **Feedback Primitives (reuse everywhere):**
  - `Modal` for forms, Brand Kit & News Ticker editing, Drive Sync settings, Keyboard Shortcuts (`?`), Export Presets, and JSON/Agent Inspector.
  - `ConfirmDialog` for destructive actions (delete asset, delete ticker, overwrite manifest, revoke Drive sync, cancel render).
  - `ToastProvider` for non-blocking status (autosave/upload progress/done, auth events, Drive sync, missing-asset relink alerts, render lifecycle, copy JSON).

## Verification Protocol
Before ending any phase, provide:
1. The exact command(s) to run typecheck, tests, and build (e.g., `pnpm typecheck && pnpm test && pnpm build`).
2. A 3–5 item manual verification checklist for the user (noting both `DATA_MODE=mock` Guest flow and `DATA_MODE=live` where applicable).
3. The updated `handoff.md` snippet.
