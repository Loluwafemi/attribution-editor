Follow all engineering, security, multi-tenancy, testing, and UI rules in `AGENTS.md`, `CLAUDE.md`, `architecture.md`, `ui-spec.md`, and `manifest.schema.json`.
- Always scope DB queries (including `news_tickers`) and S3 keys by `tenant_id`.
- Never use `ffmpeg.wasm` for full-res exports.
- Route all data/storage/auth/queue providers through a single `switch (process.env.DATA_MODE)` factory (`case 'mock'` for deterministic fixtures + Guest User `tenant_id: 'guest-demo'`; `case 'live'` for real PostgreSQL/Redis/S3/OAuth). Never scatter `if (isMock)` checks.
- Write and run automated tests (`pnpm test`) for critical operations (manifest validation, `tenant_id` scoping, upload validation, render idempotency/FFmpeg filtergraph, Undo/Redo, Trim In/Out, ticker overlaps).
- Support reusable news tickers with per-video selection and time-window scheduling (`startSec`, `endSec`).
- Keep editor self-sufficient: Undo/Redo, Trim In/Out, per-slot audio/transitions, waveforms, `16:9`/`9:16`/`1:1` presets, autosave, and keyboard shortcuts.
- Use Studio Slate dark theme + responsive layouts + reusable `Modal`, `ConfirmDialog`, and `ToastProvider`.
- Keep completions concise, strictly typed (TypeScript), and aligned with `handoff.md`.
