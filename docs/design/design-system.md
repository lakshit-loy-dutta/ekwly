# Ekwly — Design System, Surface Hierarchy & Accessibility Spec

> **Design Philosophy:** "Restrained Financial Precision" — Clean, calm fintech clarity (Wise / Linear discipline) paired with skeuomorphic thermal receipt tactility. Zero AI-template clichés.
> **Target Platforms:** Web PWA, Android Native (Capacitor 8), iOS Native (Capacitor 8).

---

## 1. Color & Semantic Tokens (`src/styles/theme.css` & `components.css`)

| Semantic Token                      | Light Mode            | Dark Mode             | Usage                                        |
| :---------------------------------- | :-------------------- | :-------------------- | :------------------------------------------- |
| `--bg-page`                         | `#f5f8fc`             | `#050914`             | Root canvas & OS status/gesture bar sync     |
| `--bg-surface`                      | `#ffffff`             | `#0e1624`             | Primary cards, bottom sheets, inputs         |
| `--bg-subtle`                       | `#eaf2fb`             | `#152238`             | Secondary pills, hover surfaces              |
| `--text-main`                       | `#0b192c`             | `#f8fafc`             | Headings, dish names, currency figures       |
| `--text-muted`                      | `#52637a`             | `#94a3b8`             | Labels, metadata, timestamps                 |
| `--border` / `--border-hover`       | `#dce6f2` / `#9cc4ec` | `#1e2c42` / `#2e4a70` | Hairlines & focus/hover accents              |
| `--receipt-bg` / `--receipt-border` | `#fffdf8` / `#cbd5e1` | `#131f33` / `#273c5c` | `.pos-receipt` thermal paper surface         |
| `--color-primary`                   | `#0080ff`             | `#0080ff`             | Primary CTAs, active selections              |
| `--color-success`                   | `#10b981`             | `#10b981`             | Settled status, incoming funds, discounts    |
| `--color-warning`                   | `#f59e0b`             | `#f59e0b`             | Partial claims, offline pill, drafts         |
| `--color-danger`                    | `#df1b41`             | `#df1b41`             | Outgoing debts, over-claimed alerts, deletes |

---

## 2. Surface Hierarchy & Anti-Slop Rules (`src/styles/components.css`)

1. **Tier 1 — `.glass-chrome`:** True `backdrop-filter: blur(20px) saturate(160%)` reserved strictly for the sticky top header (`AppRouter.tsx`).
2. **Tier 2 — `.glass-dock`:** Elevated floating capsule (`backdrop-filter: blur(22px) saturate(180%)`) reserved strictly for `<BottomDock/>` and the floating session/trip action bar.
3. **Tier 3 — Architectural Surfaces (`.surface-card`):** Scrolling cards use solid `--bg-surface` on `--bg-page` with sharp `1px` `--border` hairlines and restrained shadow depth (no translucent gradients on scrolling cards).
4. **Enforced Anti-Slop Rules (Verified in Stage 4):**
   - **No dotted wallpaper backgrounds:** `.bg-grid-pattern` removed from all views and layouts.
   - **No infinite shine sweeps:** `.premium-gradient-card::before` `@keyframes shine` removed.
   - **No `<Sparkles/>` spam:** Lucide `Sparkles` is reserved strictly for the AI Magic Bill Scanner.
   - **Compact editorial headers:** Top-level views (`Home`, `Ledger`, `Friends`, `Analytics`, `Lobby`, `Profile`) use left-aligned editorial headers (`title` + subtitle + right-aligned action) so live data sits above the fold.
   - **Restrained typography:** `@fontsource-variable/inter` bundled locally; prefer clean sentence-case labels (`text-xs font-semibold text-muted`) over loud uppercase tracking.
   - **No novelty receipt text or inline emojis:** Removed `"★ OFFICIAL BILL SPLIT ★"` and UI chrome emojis (`💡` replaced by Lucide `Lightbulb`).

---

## 3. High-Refresh-Rate (60Hz–240Hz) Rules

- **GPU-Composited Only:** Animate only `transform` and `opacity` (plus Framer Motion `layout="position"`).
- **Zero-Re-Render Rolling Counters:** `<AnimatedNumber/>` interpolates via `requestAnimationFrame` writing directly to `spanRef.current.textContent` with `tabular-nums`.
- **Tabular Numerals:** All currency amounts, quantities, fractions, percentages, and PINs must use `tabular-nums`.
- **No Native Browser Dialogs:** Always use `<ConfirmSheet/>`, `<BottomSheet/>`, and `showToast` instead of `window.alert`/`confirm`/`prompt`.
- **Proper Icons Over Emojis:** Always use `lucide-react` icons over inline emojis in app UI.

---

## 4. Receipt-First Workbench & Shareable Export Specifications

- **Receipt-First Workbench (Shipped in Stage 4B):** Compact `SessionContextBar` (Venue input + horizontal People strip; `Live Sync` housed in `TableRosterSheet`), `ThermalReceiptCard` visible immediately above the fold, single source of truth for Taxes / Service Charge / Discounts directly inside the tappable receipt summary footer, `AddItemSheet` with rapid `Add & next`, and floating Tab 1 dock (`Grand Total`, `Scan`, `+ Item`, `Settle`).
- **Shareable Single-Bill, Nudge & Trip Bento PNGs (`src/lib/bentoReceipt.ts`):** Theme-independent dark slate sawtooth ticket (`#152238 -> #111C2E` over `#070D19`, 28 teeth, perforated notches) embedding scannable UPI QRs for unsettled creditors. Stage 5B adds `exportTripBentoCard` summarizing Total Trip Spend, average per person, stops/categories, net balances, and consolidated transfers.
- **PDF Statements (`src/lib/pdf.ts`):** Crisp vector `[E=]kwly` header (`brandCanvas.ts`), Master Bill Breakdown, right-aligned Accounting Summary, Payments to Restaurant, Settlement Transactions with embedded UPI QR cards, and page-break-safe Individual Settlements. Stage 5B adds `exportTripToPDF` (Page 1: Executive Summary, Member Contribution Table, Consolidated Settlements + UPI QRs; Page 2+: Day-grouped or Continuous Stop breakdown).

---

## 5. Accessibility Status (Stage 4 Completed)

- **Typography (`AUD-33`):** `@fontsource-variable/inter` bundled locally; `ekwly_theme` unified across `index.astro`, `LegalLayout.astro`, and `delete-account.astro`.
- **Zoom & Reduced Motion (`AUD-31`, `AUD-14`):** `maximum-scale=1, user-scalable=0` removed from `index.astro`; app wrapped in `<MotionConfig reducedMotion="user">`.
- **Dialogs, Live Regions & Semantics (`AUD-14`, `AUD-31`):** `BottomSheet`, `SpotlightTour`, and `QrScannerModal` implement `role="dialog"`, `aria-modal="true"`, and `Escape` dismissal; `showToast` uses `role="status"` + `aria-live="polite"`; `BrandLogo` uses React `useId()`; nested clickable cards in `Home` and `Friends` replaced with semantic `<button>` elements.
