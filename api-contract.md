# API Contract (v1)

Session-authenticated endpoints accept a valid **Google OAuth Session** or—when `DATA_MODE=mock`—the automatic **Guest User** session (`tenant_id: 'guest-demo'`). Scoped API keys (`Authorization: Bearer ave_...`) are accepted on asset reads (`assets:read`), project manifest access (`projects:write`), ticker library access (`tickers:write`), and render operations (`render:write`). Invalid, expired, revoked, or insufficiently scoped keys are rejected. Operations are scoped to the authenticated tenant.

## Uploads & Assets
- `POST /api/assets/presign` — Body: `{ kind, filename, contentType, sizeBytes }`. Returns `{ assetId, uploadUrl, storageKey }`.
- `POST /api/assets/:id/complete` — Marks direct S3 upload complete and queues probe + waveform peak extraction.
- `GET /api/assets?kind=main|intro|cast|flyer|outro|watermark` — Lists tenant assets (including `waveformUrl` when ready); accepts `assets:read`.
- `DELETE /api/assets/:id` — Deletes asset (triggers UI `ConfirmDialog` first).

## Brand Kits
- `GET /api/brand-kits` — List tenant brand kits.
- `POST /api/brand-kits` — Create/update default intro, outro, watermark, and attribution metadata.

## News Tickers (Reusable Library)
- `GET /api/tickers` — List all tenant-scoped customizable tickers; accepts `tickers:write`.
- `POST /api/tickers` — Create a ticker (`name`, `items[]`, `speedPxPerSec`, `position`, `heightPx`, `bgColor`, `textColor`, `accentColor`, `separator`); accepts `tickers:write`.
- `PATCH /api/tickers/:id` — Update ticker styling or items; accepts `tickers:write`.
- `DELETE /api/tickers/:id` — Delete ticker preset (triggers UI `ConfirmDialog` first); accepts `tickers:write`.

Run the separate render worker with `pnpm worker:render` or `docker compose -f docker-compose.worker.yml up --build` when using `DATA_MODE=live`. The container profile bundles FFmpeg/ffprobe and applies CPU/memory/process limits. Configure Redis, PostgreSQL, and S3-compatible storage in `.env`.

## Projects & Manifest
- `GET /api/projects/:id` — Returns project + `activeManifest` (slots with trim/audio/transitions, aspect ratio, poster frame, scheduled `tickers[]`) conforming to `manifest.schema.json`; accepts `projects:write`.
- `PATCH /api/projects/:id/manifest` — Validates against `manifest.schema.json` and saves (used by debounced autosave and manual edits); accepts `projects:write`.

## Render Jobs (Human + AI Agent)
- `POST /api/renders` — Requires `Idempotency-Key`. Body: `{ projectId, manifest, preset }`. Validates and snapshots the manifest, then enqueues it in Redis/BullMQ. Returns `202 { jobId, stage: "QUEUED" }`; accepts `render:write`.
- `GET /api/renders/:jobId` — Returns `{ jobId, stage, progressPct, outputUrl, posterUrl, errorCode }` from persisted worker progress; accepts `render:write`.
- `GET /api/renders/:jobId?artifact=output|poster` — Redirects to a tenant-scoped, short-lived S3 download URL after completion; accepts `render:write`.
- `POST /api/renders/:jobId/cancel` — Cancels queued/active render job; accepts `render:write`.

## Google Drive Workspace Sync
- `GET /api/drive/status` — Returns `{ connected, folderId, lastSyncedAt, tokenExpired }`.
- `POST /api/drive/sync` — Pushes/pulls `manifest.json`, Brand Vault assets, `tickers.json`, and completed exports to the user's app folder.
- `DELETE /api/drive/disconnect` — Revokes Drive sync link (UI requires `ConfirmDialog`).

## API Keys (AI Agents)
- `GET /api/api-keys` — List masked keys.
- `POST /api/api-keys` — Create scoped key (`render:write`, `assets:read`, `projects:write`, `tickers:write`). Returns plaintext token **once**.
- `DELETE /api/api-keys/:id` — Revoke key.

## Billing & Usage (Phase 7)
- `GET /api/billing/summary` — Tenant-authenticated plan, subscription status, available credits, and current-period usage.
- `GET /api/usage` — Tenant-authenticated, paginated usage and credit-ledger history.
- `POST /api/billing/checkout` — Creates a checkout session for a server-selected plan; client input must not select a price or entitlement.
- `POST /api/billing/portal` — Creates a customer billing-portal session for the authenticated tenant.
- `POST /api/webhooks/stripe` — Verifies the Stripe signature and processes subscription events idempotently. Resolve the tenant from the verified provider-customer mapping; do not trust client-supplied tenant IDs.
- Render estimate endpoint — Returns a server-computed credit estimate for the authenticated tenant and validated manifest/preset. Enqueue uses the same calculator and reserves credits atomically.
