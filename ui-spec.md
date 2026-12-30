# UI Spec — Attribution Video Editor

## 1. Visual Theme: "Studio Slate" (Creator Dark)
- **Canvas Background:** `#0B0D10` (deep obsidian) — maximizes contrast for video thumbnails and PiP ad-flyer previews.
- **Elevated Surface / Panels:** `#13171D` with `1px solid #232A34` hairline borders.
- **Primary Text:** `#F3F6FA` | **Muted Text:** `#8B98A9`.
- **Single Brand Accent:** Electric Cyan `#06B6D4` (used strictly for active slots, attribution/watermark safe-zone guides, primary CTAs, playhead, and render progress).
- **Semantic States:** Success `#10B981`, Warning `#F59E0B` (e.g., expired Drive token, missing asset, overlapping ticker), Danger `#EF4444` (destructive actions, failed renders).
- **Typography:** Clean sans-serif (`Inter`) for UI; monospace (`JetBrains Mono`) strictly for timecodes (`HH:MM:SS:FF`), dimensions, and the JSON/Agent Inspector.

## 2. Responsive Layout Breakpoints
- **Desktop (`>= 1024px`):** Split-view Studio
  - **Top Bar:** Project title, Autosave badge (`Saved` / `Saving...` / `Unsaved`), Undo/Redo buttons, Aspect Ratio switcher (`16:9` / `9:16` / `1:1`), Google Drive Sync status pill, `?` Shortcuts button, `JSON / Agent Inspector`, `Export` CTA, User avatar menu.
  - **Left Rail (`280px`):** Brand Vault (reusable Intro, Outro, Watermark, Cast assets), News Ticker Library (create/clone/select multiple tickers), and asset uploader.
  - **Center Stage:** Interactive HTML5/Canvas preview with `Space`/`J`/`K`/`L` transport bar, live timecode, safe-zone guides, PiP Flyer calibrator, and live scrolling ticker overlay.
  - **Bottom Dock:** Zoomable 5-slot Assembly Timeline (`Intro → Main [PiP + Watermark] → Cast/Credits → Outro`) with **audio waveforms**, draggable **Trim In/Out handles**, magnetic snapping, transition badges, markers, and a **Ticker Schedule Track** showing colored time-window bars (`startSec`–`endSec`).
  - **Right Inspector (`300px`):** Context-sensitive controls for the selected slot (trim, volume/mute/fade, transition), PiP flyer, watermark, poster frame picker, or scheduled ticker.
- **Tablet (`768px – 1023px`):** Collapsible left rail (drawer), stacked preview + horizontal scrollable 5-slot & ticker timelines, slide-over Inspector.
- **Mobile (`< 768px`):** Single-column layout with sticky preview on top and bottom **tabbed editor**:
  `Intro | Main | Flyer/PiP | Tickers | Credits | Outro | Export`

## 3. Keyboard Shortcuts (Shown in `?` Modal)
- `Space`: Play / Pause
- `J` / `K` / `L`: Step back / Pause / Step forward
- `←` / `→`: Frame-by-frame nudge
- `Ctrl/Cmd + Z` & `Ctrl/Cmd + Shift + Z`: Undo / Redo
- `?`: Open Shortcuts Cheatsheet Modal

## 4. Mandatory Reusable Feedback Primitives
Never use native browser `alert()`, `confirm()`, or `prompt()`.

1. **`Modal`** (accessible focus trap, ESC close, backdrop blur)
   - Used for: Asset Uploader, Brand Kit editor, News Ticker builder/editor, Export Presets (with estimated file size), Keyboard Shortcuts (`?`), Google Drive Sync settings, JSON/Agent Inspector (with one-click copy), API Key creation.
2. **`ConfirmDialog`** (explicit Cancel + Danger/Primary action button)
   - Required before: Deleting an asset, deleting a ticker preset, removing a scheduled ticker from a video, overwriting an active manifest, disconnecting/revoking Google Drive sync, cancelling an active render job.
3. **`ToastProvider`** (non-blocking bottom-right on desktop, top-center on mobile, auto-dismiss except errors)
   - Triggered for: Upload started/completed/failed, autosave error, ticker saved/scheduled, missing-asset relink warning, Google OAuth sign-in/out, Drive sync success/token-expired warning, render stage transitions (`QUEUED → COMPLETED | FAILED`), copy-JSON confirmation.

## 5. Core Empty, Loading & Error States
- **Empty Slots:** Dashed `#232A34` dropzones showing the exact slot label and accepted formats.
- **Missing / Unlinked Asset:** Amber outline on slot with one-click `Relink Asset` CTA.
- **Empty Ticker Track:** Clear CTA (`+ Add Ticker to Timeline`) allowing multi-select from saved `news_tickers` and quick `startSec` / `endSec` inputs.
- **Time-Window Overlap Hint:** Non-blocking warning badge if two tickers share the same `position` (`top` or `bottom`) during overlapping seconds.
- **Drive Token Expired:** Non-blocking amber banner/pill with one-click `Reconnect Google Drive` CTA.

## 6. Creator Usage & Billing
- **Navigation:** Add Usage & Billing to the account/workspace navigation, outside the timeline workspace. Keep the editor focused; do not use persistent upsell overlays.
- **Usage page:** Show plan, subscription state, available compute credits, current-period consumption, usage history, and upgrade/manage-billing actions. Clearly distinguish one-time signup credits from recurring plan credits.
- **Plan comparison:** Compare Free, Basic, Premium, Max, and Pro using configured entitlements. Do not display invented prices, credit amounts, or limits.
- **Export estimate:** Before enqueue, show the server-computed estimated credit cost. After render, show actual credits charged and explain any estimate difference. At insufficient balance, explain that the render was not queued and show the configured next step.
- **States:** Provide responsive loading, empty, payment-required, payment-failed, canceled-subscription, insufficient-credit, and recoverable billing-provider error states. Use `ToastProvider` for non-blocking updates and existing feedback primitives for actions.
