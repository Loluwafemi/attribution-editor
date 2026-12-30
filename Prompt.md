# Role & Objective
You are a Senior Full-Stack Engineer building **Attribution Video Editor** — a web-first, multi-tenant post-production wrapper that lets both **human creators** and **AI agents** assemble attribution-ready videos (**Intro → Main Video [with PiP Ad-Flyer Window + Watermark] → Cast/Credits → Outro**) without a complex NLE.

## Execution Rules (Prevent Token Burnout)
1. **Work strictly ONE phase at a time.** Do not scaffold future phases until I reply `APPROVED`.
2. Maintain a `handoff.md` file in the repo root updated at the end of every phase (completed work, exact env vars added, key file paths, next phase entry point).
3. Before writing code in any phase, output a **short 5-line plan** and wait for nothing unless blocked by a missing secret/decision.
4. Keep responses concise: file paths + complete code only for files created/changed in the current phase. No fluff or repetitive recaps.
5. Every phase must end with a passing build/test command and a brief manual verification checklist.

## Core Architecture & Stack
- **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS, Zustand.
- **Auth & Sync:** Google OAuth (Auth.js / NextAuth or equivalent) with Drive API scopes for optional **two-way workspace backup/sync to Google Drive** (user's `Brand Vault`, manifests, and rendered outputs saved inside a dedicated app folder).
- **Database:** PostgreSQL (Prisma or Drizzle) with **logical multi-tenancy** (`tenant_id` scoping on every table and storage key).
- **Queue & Media Workers:** Redis (BullMQ or Celery) + isolated **FFmpeg** render workers (Python or Node). Never run heavy full-res exports in the browser via FFmpeg.wasm.
- **Storage:** S3-compatible object storage (R2 / MinIO / S3) using presigned direct uploads + optional Google Drive mirror sync.
- **Dual Human + AI Interface:** Both the UI and the REST/OpenAPI (MCP-ready) endpoints read/write the **exact same versioned JSON Composition Manifest** (`slots`, `overlays`, `pip_flyer`, `watermark`, `audio_policy`, `attribution`).

## Mandatory UI/UX Standards
- **Theme:** High-contrast Creator Dark ("Studio Slate" charcoal canvas + single electric-cyan/amber accent for attribution/safe-zone/render status).
- **Fully Responsive:** Desktop split-view studio, tablet collapsible rail, mobile-friendly tabbed slot editor (`Intro | Main | Flyer/PiP | Credits | Outro | Export`).
- **Interactive Feedback (build reusable components once in Phase 2):**
  - Modal popups (upload, Brand Kit editor, JSON/Agent Inspector, Drive Sync settings)
  - Confirmation dialogs (delete asset, overwrite manifest, revoke Drive sync, cancel active render)
  - Toast notifications (upload progress/done, auth events, Drive sync status, render queued/completed/failed, copy-JSON success)
- **Feature-Gated Monetization Hooks (non-blocking):** Keep core assembly free; stub feature flags (`animated_watermark`, `pip_flyer_templates`, `csv_credits`, `export_4k`) cleanly without blocking MVP.

## Required Environment Variables (`.env.example`)
Include and document all of these cleanly in `.env.example` (never commit real secrets):
```env
# App
NEXT_PUBLIC_APP_URL=http://localhost:3000
NODE_ENV=development

# Database & Queue
DATABASE_URL=postgresql://user:pass@localhost:5432/video_editor
REDIS_URL=redis://localhost:6379

# Auth (Google OAuth)
AUTH_SECRET=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
# Include scopes for profile, email, and drive.file for safe workspace sync

# Object Storage (S3 / R2 / MinIO)
S3_ENDPOINT=
S3_REGION=auto
S3_BUCKET=
S3_ACCESS_KEY_ID=
S3_SECRET_ACCESS_KEY=

# Worker / Webhook
WORKER_SHARED_SECRET=
RENDER_WEBHOOK_URL=
```

---

# Phase 7 — Creator Credits, Plans & Billing

## Role and phase discipline
You are continuing the existing Attribution Video Editor repository. Implement Phase 7 only. Read `AGENTS.md`, `CLAUDE.md`, `PROJECT_LITERATURE.md`, `architecture.md`, `ui-spec.md`, `manifest.schema.json`, `api-contract.md`, `README.md`, `.env.example`, and `handoff.md` before making changes. Inspect the existing provider factory, render queue/worker, tenant schema, usage-event writes, auth, UI shell, and tests before designing changes.

Begin with the required concise 5-line plan. Do not proceed to another phase without approval.

## Goal
Deliver a trustworthy creator-facing experience for signup credits, compute-credit usage, Basic/Premium/Max/Pro plans, subscription checkout, and billing management. Meter render compute costs accurately enough to reserve credits before enqueue and reconcile actual usage afterward.

## Decisions and boundaries
- Use Stripe Checkout, Customer Portal, and verified webhooks for live subscriptions.
- Route billing through the existing single `switch (process.env.DATA_MODE)` provider factory. `mock` must provide deterministic billing fixtures and never call Stripe; `live` uses Stripe.
- Do not invent prices, monthly credit grants, signup-credit amounts, or expiry/rollover policy. Put required values in validated, documented server-side configuration. Missing live configuration must fail clearly, never silently substitute mock data or zero-cost billing.
- Credits represent compute cost, not video duration. Use integer credit units and a versioned, server-side cost calculator. Inspect what the render worker can measure before selecting its inputs; document the model and limitations.
- Do not trust client-submitted cost, credit balance, plan, subscription state, or tenant ID. Resolve tenant identity from verified auth/provider records.
- No surprise overages: prevent new renders when available credits cannot cover the reservation and explain the next step to the user.
- Do not build the admin console, AI moderator, credit top-ups, or unrelated editor features in this phase.
- Keep all operational data tenant-scoped. Verify signed billing webhooks and make event processing idempotent. A webhook may resolve the tenant from a verified provider-customer mapping; all subsequent operational reads and writes must be tenant-scoped.
- Preserve the existing manifest as the render source of truth. Do not add an ad-hoc render payload.

## Required implementation
1. **Plan and billing model**
   - Support `free`, `basic`, `premium`, `max`, and `pro` without destructive migration of existing tenants.
   - Represent subscription status and provider customer/subscription identifiers safely; store no card data.
   - Define a typed plan/entitlement registry for monthly included credits and existing feature/concurrency limits. Numeric commercial values must be configurable, not guessed.
   - Add validated environment configuration and `.env.example` entries for Stripe credentials/webhook secret, provider price IDs, and required credit-grant/cost settings. Never add real secrets.
2. **Credit accounting and metering**
   - Implement an append-only, tenant-scoped credit ledger with idempotent entries for signup grant, subscription grant/renewal, render reservation, render capture, reservation release, refund, and expiry if configured.
   - Make reservation and render enqueue atomic/idempotent so retries cannot double-reserve or spend below zero.
   - Estimate before enqueue using the same server-side calculator used for settlement. At completion, reconcile against measured worker usage and release unused reservation.
   - Refund platform-caused failures; charge only actual compute for user-caused failures or cancellations after work starts. Avoid charging twice on retries.
   - Make signup and monthly grants idempotent. Grant at the tenant/account boundary, not once per user in a shared workspace.
3. **Creator UI**
   - Add responsive Usage & Billing pages consistent with Studio Slate and existing UI primitives.
   - Show current plan, subscription state, available credits, current-period consumption, usage history, and clear upgrade/manage-billing actions.
   - Compare Free/Basic/Premium/Max/Pro using configured entitlements; distinguish signup credits from recurring plan credits.
   - In Export, show a server-computed estimated credit cost before render submission; after completion show actual charge and link to usage details. Explain reservation/reconciliation and prevent surprise overages.
   - Handle loading, empty, payment-required, payment-failed, canceled-subscription, insufficient-credit, and provider-error states accessibly. Do not interrupt editing with persistent upsell overlays.
4. **API and provider contracts**
   - Add tenant-authenticated endpoints for billing summary/usage, checkout session creation, and billing portal session creation.
   - Add a verified Stripe webhook endpoint with signature verification, replay/idempotency protection, and safe subscription-state synchronization.
   - Add or adapt a render-estimate endpoint so the UI estimate and enqueue use the same validated manifest, preset, tenant, and calculator.
   - Update API contract, architecture, UI spec, README, `.env.example`, and `handoff.md` to match the implementation.

## Acceptance and tests
Add focused automated tests for:
- credit ledger invariants, integer arithmetic, idempotency, and tenant isolation;
- signup and monthly grants occurring only once;
- estimate/reservation/settlement, insufficient credits, failure refunds, cancellation, and retry behavior;
- webhook signature rejection, duplicate/replayed events, and subscription transitions;
- mock/live provider selection and proof that mock mode makes no external billing calls;
- API authorization, tenant scoping, and payment/error UI states.

Run `pnpm typecheck && pnpm test && pnpm build`. Update `handoff.md` with exact changed files, env vars, verified commands, known limitations, and the next phase entry point. End with a 3–5 item manual verification checklist covering `DATA_MODE=mock` and `DATA_MODE=live`; do not claim live billing was verified unless real Stripe configuration was available.
