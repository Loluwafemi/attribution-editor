# API Contract (v1)

All endpoints require either a valid **Google OAuth Session**, a scoped **API Key** (`Authorization: Bearer ave_...`), or—when `DATA_MODE=mock`—the automatic **Guest User** session (`tenant_id: 'guest-demo'`). Every operation is strictly scoped to the caller's `tenant_id` and routed through the central `switch (process.env.DATA_MODE)` provider factory.

## Uploads & Assets
- `POST /api/assets/presign` — Body: `{ kind, filename, contentType, sizeBytes }`. Returns `{ assetId, uploadUrl, storageKey }`.
- `POST /api/assets/:id/complete` — Marks direct S3 upload complete and queues probe + waveform peak extraction.
- `GET /api/assets?kind=main|intro|cast|flyer|outro|watermark` — Lists tenant assets (including `waveformUrl` when ready).
- `DELETE /api/assets/:id` — Deletes asset (triggers UI `ConfirmDialog` first).

## Brand Kits
- `GET /api/brand-kits` — List tenant brand kits.
- `POST /api/brand-kits` — Create/update default intro, outro, watermark, and attribution metadata.

## News Tickers (Reusable Library)
- `GET /api/tickers` — List all tenant-scoped customizable tickers.
- `POST /api/tickers` — Create a ticker (`name`, `items[]`, `speedPxPerSec`, `position`, `heightPx`, `bgColor`, `textColor`, `accentColor`, `separator`).
- `PATCH /api/tickers/:id` — Update ticker styling or items.
- `DELETE /api/tickers/:id` — Delete ticker preset (triggers UI `ConfirmDialog` first).

## Projects & Manifest
- `GET /api/projects/:id` — Returns project + `activeManifest` (slots with trim/audio/transitions, aspect ratio, poster frame, scheduled `tickers[]`) conforming to `manifest.schema.json`.
- `PATCH /api/projects/:id/manifest` — Validates against `manifest.schema.json` and saves (used by debounced autosave and manual edits).

## Render Jobs (Human + AI Agent)
- `POST /api/renders` — Headers: `Idempotency-Key`. Body: `{ projectId, manifest, preset }`. Returns `202 { jobId, stage: "QUEUED" }`.
- `GET /api/renders/:jobId` — Returns `{ jobId, stage, progressPct, outputUrl, posterUrl, errorCode }`.
- `POST /api/renders/:jobId/cancel` — Cancels queued/active render job.

## Google Drive Workspace Sync
- `GET /api/drive/status` — Returns `{ connected, folderId, lastSyncedAt, tokenExpired }`.
- `POST /api/drive/sync` — Pushes/pulls `manifest.json`, Brand Vault assets, `tickers.json`, and completed exports to the user's app folder.
- `DELETE /api/drive/disconnect` — Revokes Drive sync link (UI requires `ConfirmDialog`).

## API Keys (AI Agents)
- `GET /api/api-keys` — List masked keys.
- `POST /api/api-keys` — Create scoped key (`render:write`, `assets:read`, `projects:write`, `tickers:write`). Returns plaintext token **once**.
- `DELETE /api/api-keys/:id` — Revoke key.
