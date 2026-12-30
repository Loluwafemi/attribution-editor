# AGENTS.md — Multi-Agent Workspace Instructions

Read `CLAUDE.md`, `PROJECT_LITERATURE.md`, `architecture.md`, `ui-spec.md`, `manifest.schema.json`, and `handoff.md` before making changes.

## Shared Conventions
- **Package Manager:** `pnpm`
- **Database:** PostgreSQL with strict `tenant_id` scoping on every query and S3 key (`tenants/{tenant_id}/...`), including `news_tickers`.
- **State Machine:** `QUEUED → PROBING → NORMALIZING → COMPOSITING → UPLOADING → COMPLETED | FAILED`.
- **UI Primitives:** Always reuse `Modal`, `ConfirmDialog`, and `ToastProvider`—never use native `alert()`, `confirm()`, or `prompt()`.
- **Editor Feel:** Maintain Undo/Redo stack in Zustand for all manifest mutations; support `Space`/`J`/`K`/`L`, Trim In/Out, snapping, waveforms, autosave, and `16:9`/`9:16`/`1:1` aspect ratio presets.
- **Manifest First:** All timeline, transition, audio, multi-ticker scheduling, API, and FFmpeg worker changes MUST conform to `manifest.schema.json`.
- **Auth & Drive Sync:** Google OAuth uses `openid email profile https://www.googleapis.com/auth/drive.file`. Handle token expiry and missing-asset relinking gracefully.
- **Billing & Compute Credits:** Credits represent compute usage, not video duration. Never trust client-submitted balances, costs, plan entitlements, or tenant IDs. Use an append-only, idempotent, integer-based, tenant-scoped credit ledger; reserve before enqueue and reconcile after rendering. Do not invent prices, credit grants, or plan allowances.

## Testing & Data Mode Rules
- **Critical-Path Tests Required:** Every phase must include and pass automated tests (`pnpm test`) for critical operations touched (schema validation, `tenant_id` scoping, upload validation, render idempotency/state machine, FFmpeg filtergraph compilation, Undo/Redo, Trim In/Out, ticker overlap detection).
- **Central `DATA_MODE` Switch:** Route all data/storage/auth/queue providers through a single factory using `switch (process.env.DATA_MODE)`:
  - `case 'mock'`: Serve deterministic fixture data (`CompositionManifestV1`, Brand Vault assets, synthetic waveforms, `news_tickers`, simulated render jobs, and billing fixtures) with a **Guest User** session (`tenant_id: 'guest-demo'`). Billing fixtures must not call external services.
  - `case 'live'`: Use real PostgreSQL, Redis, S3/R2/MinIO, Google OAuth/Drive sync, and the configured billing provider.
  - Do not scatter `if (isMock)` conditionals in UI components or API routes.
- **Billing Tests:** For billing changes, test tenant isolation, ledger invariants, grant/reservation/settlement/refund idempotency, insufficient-credit behavior, webhook signature/replay handling, and mock mode's lack of external billing calls.

## Agent Handoff Protocol
Before finishing any task:
1. Run `pnpm typecheck && pnpm test && pnpm build` (or note if not yet runnable).
2. Update `handoff.md` with exact files changed, new env vars, and open blockers.
3. Never leave unrequested TODOs that break existing builds.
