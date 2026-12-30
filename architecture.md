```markdown
# System Architecture — Attribution Video Editor

## 1. High-Level Topology
```text
[ Human Creator (Web UI) ]      [ AI Agent / Automation (REST / MCP) ]
            │                                  │
            └───────────────┬──────────────────┘
                            ▼
            [ Next.js App Server + API Layer ]
              • Google OAuth + drive.file
              • Scoped API Keys (ave_...)
              • Manifest Validator (manifest.schema.json)
              • Tenant-Scope Guard (tenant_id)
              • Data Provider Factory (switch DATA_MODE)
                 │          │             │
                 ▼          ▼             ▼
          [ PostgreSQL ] [ Redis Queue ] [ S3 / R2 / MinIO ]
                 │          │             ▲
                 │          ▼             │
                 │   [ FFmpeg Worker(s) ]─┘
                 │     • Probe, Waveform & Thumbnail
                 │     • Trim, Normalize & Aspect Ratio Fit/Fill
                 │     • Composite (Transitions + PiP Flyer + Watermark + Timed Tickers)
                 │     • Per-Slot Audio Fade/Ducking & Loudness (-14 LUFS)
                 │
                 ▼
       [ Google Drive Workspace Sync (Optional) ]
         • User's isolated app folder via drive.file
         • Mirrors manifests, Brand Vault, tickers & final exports

```
## 2. Logical Multi-Tenancy Boundary
 * **Database:** Every operational table (assets, brand_kits, news_tickers, projects, render_jobs, usage_events, credit_ledger, api_keys, drive_sync_links) MUST include tenant_id (indexed). Queries without a tenant_id predicate are forbidden.
 * **Object Storage:** Every key is prefixed with tenants/{tenant_id}/:
   * Raw uploads: tenants/{tenant_id}/assets/{asset_id}/{filename}
   * Proxies/thumbs/waveforms: tenants/{tenant_id}/proxies/{asset_id}/...
   * Final renders: tenants/{tenant_id}/renders/{job_id}/output.{ext}
   * Poster frame: tenants/{tenant_id}/renders/{job_id}/poster.jpg
 * **Auth Context:** Resolved server-side from either the verified Google OAuth session, the hashed api_keys record, or (when DATA_MODE=mock) the deterministic Guest User (tenant_id: 'guest-demo')—never trusted from client request bodies.
## 3. Data Provider Switch (DATA_MODE: Mock vs. Live)
All repository, storage, auth, render-queue, and billing services MUST be resolved through a single central factory (src/lib/providers/index.ts) using a switch statement on process.env.DATA_MODE:
```ts
export type DataMode = 'mock' | 'live';

export function getDataProviders(mode: DataMode = (process.env.DATA_MODE as DataMode) ?? 'mock') {
  switch (mode) {
    case 'mock':
      return createMockProviders(); // Fixtures + synthetic waveforms + Guest User ('guest-demo') + simulated render jobs
    case 'live':
      return createLiveProviders(); // PostgreSQL + Redis/BullMQ + S3/R2/MinIO + Google OAuth/Drive + Stripe
    default:
      throw new Error(`Unsupported DATA_MODE: ${mode}`);
  }
}

```
 * **No scattered conditionals:** UI components, API routes, and server actions call getDataProviders()—never if (isMock).
 * **Guest User in mock mode:** Automatically authenticates as guest-demo so developers, QA, and first-time testers can exercise the full 5-slot editor, Brand Vault, multi-ticker scheduler, simulated render progress, and deterministic billing fixtures without external credentials.
## 4. Billing and Compute-Credit Architecture
 * **Plans:** Support `free`, `basic`, `premium`, `max`, and `pro`. Prices, credit allowances, signup grants, and entitlements come from validated server-side configuration; do not hardcode assumed commercial values.
 * **Provider:** Stripe is used in `live` mode for Checkout, Customer Portal, and signed subscription webhooks. `mock` mode provides deterministic billing fixtures and never calls Stripe. Do not store payment-card data.
 * **Credit ledger:** Use an append-only, integer-based, tenant-scoped ledger for grants, reservations, captures, releases, refunds, and configured expirations. Enforce idempotency for each business operation; do not treat a mutable balance as the accounting source of truth.
 * **Render accounting:** Estimate and reserve credits atomically with idempotent render enqueue. Reconcile against measured worker usage on completion and release unused reservation. Retries must not duplicate charges. Platform-caused failures are refunded; user-caused failures/cancellations charge only compute already consumed.
 * **Webhook boundary:** Verify provider signatures and make event processing replay-safe. Resolve the tenant from the verified provider-customer mapping, then scope operational reads/writes by `tenant_id`; never trust a client-supplied tenant or plan.
## 5. Core Database Tables (PostgreSQL)
| Table | Purpose |
|---|---|
| tenants | Workspace record, plan tier (free / basic / premium / max / pro), subscription state/provider identifiers, quotas, retention policy. |
| users | Google OAuth identity, email, role, linked tenant_id. |
| api_keys | Hashed agent tokens (ave_...), scopes (render:write, assets:read, projects:write, tickers:write), expiry. |
| assets | All 6 asset kinds (main, intro, cast, flyer, outro, watermark), storage key, duration, fps, resolution, audio channels, waveform_key, sha256. |
| brand_kits | Reusable default intro, outro, watermark, and attribution metadata per tenant. |
| news_tickers | Reusable customizable ticker presets (name, items_json, speed_px_per_sec, position, height_px, bg_color, text_color, accent_color, separator, loop_count). |
| projects | Editable workspace containing active_manifest_json (validated against manifest.schema.json) and autosaved_at. |
| render_jobs | idempotency_key, immutable manifest_snapshot_json, stage, progress_pct, output_key, poster_key, error_code. |
| usage_events | Append-only product usage events for analytics and quota reporting. |
| credit_ledger | Append-only tenant-scoped compute-credit grants, reservations, captures, releases, refunds, and expiration entries with idempotency references. |
| drive_sync_links | Encrypted OAuth refresh/access tokens, Drive app folder_id, last_synced_at, status. |
## 6. Render Pipeline State Machine
 1. QUEUED — Validated manifest persisted; job pushed to Redis with Idempotency-Key.
 2. PROBING — ffprobe extracts duration, FPS, resolution, audio channels, and lightweight waveform peaks.
 3. NORMALIZING — Trims each slot (trimStartSec, trimEndSec), applies target aspectRatio (16:9/9:16/1:1) with fit/fill, and transcodes to a common CFR mezzanine & sample rate (44.1kHz or 48kHz).
 4. COMPOSITING — Compiles and executes the FFmpeg filtergraph:
   * Concatenates intro → main → cast → outro with per-slot transitions (cut, cross_dissolve, fade_to_black).
   * Applies per-slot volume, mute, fade-in, and fade-out.
   * Applies pipFlyer window geometry (normalized x, y, width, height, borderRadiusPx) and audio ducking during startSec..durationSec.
   * Overlays watermark at anchor/opacity/scale/margin.
   * Renders each selected tickers[] entry as a scrolling strip overlay gated by enable='between(t,startSec,endSec)'.
   * Normalizes loudness to target LUFS and embeds attribution metadata.
 5. UPLOADING — Streams final MP4/WebM + poster.jpg (at output.posterFrameSec) to S3; triggers optional Google Drive backup.
 6. COMPLETED / FAILED — Updates DB, publishes progress event, emits webhook if configured.
## 7. Testing & Verification Strategy
 * **Unit & Contract Tests (vitest / pnpm test):**
   * manifest.schema.json validation & round-trip serialization.
   * Multi-tenant tenant_id scoping on DB queries and S3 keys (including news_tickers).
   * Upload validation (MIME type, size limits, presign contract).
   * Render job idempotency (Idempotency-Key), state transitions (QUEUED → COMPLETED | FAILED), and FFmpeg filtergraph compilation.
   * Timeline logic (Undo/Redo stack, Trim In/Out bounds, ticker overlap detection).
   * Billing ledger invariants, tenant isolation, grant/reservation/settlement/refund idempotency, insufficient credits, webhook signature/replay handling, and mock-mode provider isolation.
 * **Fixture Parity:** Mock providers (DATA_MODE=mock) supply deterministic fixtures (CompositionManifestV1, Brand Vault assets, synthetic waveforms, news_tickers) so tests run fast and consistently without external services.
## 8. Security & Performance Guardrails
 * **Direct-to-Bucket Uploads:** Large main videos bypass the Next.js server via presigned S3 PUT URLs.
 * **No Browser Full-Res Transcoding:** Browser uses HTML5/Canvas + cached waveform peaks for lightweight proxy scrubbing; FFmpeg runs exclusively in isolated worker containers with CPU/RAM/timeout caps.
 * **Idempotency & Concurrency:** Per-tenant active job caps prevent AI batch bursts from starving interactive users.
```

Ready for the next file command.

```
