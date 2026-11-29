# Ekwly — Design System, Surface Hierarchy & Accessibility Spec

> **Design Philosophy:** "Restrained Financial Precision" — Clean, calm fintech clarity (Wise / Linear discipline) paired with skeuomorphic thermal receipt tactility. Zero AI-template clichés.
> **Target Platforms:** Web PWA, Android Native (Capacitor 8), iOS Native (Capacitor 8).

---

## 1. Color & Semantic Tokens (`src/styles/theme.css` & `components.css`)

| Semantic Token                      | Light Mode            | Dark Mode             | Usage                                        |
| :---------------------------------- | :-------------------- | :-------------------- | :------------------------------------------- |
| `--bg-page`                         | `#f2f8ff`             | `#050914`             | Root canvas & OS status/gesture bar sync     |
| `--bg-surface`                      | `#ffffff`             | `#0f1724`             | Primary cards, bottom sheets, inputs         |
| `--bg-subtle`                       | `#d8ebff`             | `#001e3b`             | Secondary pills, hover surfaces              |
| `--text-main`                       | `#001e3b`             | `#ffffff`             | Headings, dish names, currency figures       |
| `--text-muted`                      | `#475569`             | `#94a3b8`             | Labels, metadata, timestamps                 |
| `--border` / `--border-hover`       | `#d8ebff` / `#89c4ff` | `#1c2738` / `#0080ff` | Hairlines & focus/hover accents              |
| `--receipt-bg` / `--receipt-border` | `#fffdf8` / `#cbd5e1` | `#152238` / `#2c4263` | `.pos-receipt` thermal paper surface         |
| `--color-primary`                   | `#0080ff`             | `#0080ff`             | Primary CTAs, active selections              |
| `--color-success`                   | `#10b981`             | `#10b981`             | Settled status, incoming funds, discounts    |
| `--color-warning`                   | `#f59e0b`             | `#f59e0b`             | Partial claims, offline pill, drafts         |
| `--color-danger`                    | `#df1b41`             | `#df1b41`             | Outgoing debts, over-claimed alerts, deletes |

---

## 2. Surface Hierarchy & Anti-Slop Rules (`src/styles/components.css`)

1. **Tier 1 — `.glass-chrome`:** True `backdrop-filter: blur(20px) saturate(180%)` reserved strictly for the sticky top header (`AppRouter.tsx`).
2. **Tier 2 — `.glass-dock`:** Elevated floating capsule (`backdrop-filter: blur(22px) saturate(190%)`) reserved strictly for `<BottomDock/>` and the floating session/trip action bar.
3. **Tier 3 — Architectural Surfaces (`.surface-card`):** Scrolling cards use solid `--bg-surface` on `--bg-page` with sharp `1px` `--border` hairlines and restrained shadow depth (no translucent gradients on scrolling cards).
4. **Banned Visual Clichés (Enforced in Stage 4):**
   - **No dotted wallpaper backgrounds:** Remove `.bg-grid-pattern` from all pages and views.
   - **No infinite shine sweeps:** Remove `.premium-gradient-card::before` `@keyframes shine`.
   - **No `<Sparkles/>` spam:** Reserve Lucide `Sparkles` strictly for the AI Magic Bill Scanner — never on squads, share buttons, Pro badges, or filters.
   - **No identical centered icon-in-circle page headers:** Top-level views (`Ledger`, `Friends`, `Analytics`, `Lobby`, `Profile`) use compact, left-aligned editorial headers (`title` + concise subtitle + right-aligned action) so real data sits above the fold.
   - **Restrained typography:** Bundle `@fontsource-variable/inter`; avoid shouting `text-[0.65rem] font-extrabold uppercase tracking-widest` labels everywhere in favor of clear sentence-case hierarchy (`text-xs font-semibold text-muted` / `text-sm font-semibold text-main`).
   - **No novelty receipt text or inline emojis:** Remove `"★ LIVE BILL SPLIT ★"` / `"★ OFFICIAL BILL SPLIT ★"` and inline emojis (`💡`, `👋`) in UI chrome.

---

## 3. High-Refresh-Rate (60Hz–240Hz) Rules

- **GPU-Composited Only:** Animate only `transform` and `opacity` (plus Framer Motion `layout="position"`).
- **Zero-Re-Render Rolling Counters:** `<AnimatedNumber/>` interpolates via `requestAnimationFrame` writing directly to `spanRef.current.textContent` with `tabular-nums`.
- **Tabular Numerals:** All currency amounts, quantities, fractions, percentages, and PINs must use `tabular-nums`.
- **No Native Browser Dialogs:** Always use `<ConfirmSheet/>`, `<BottomSheet/>`, and `showToast` instead of `window.alert`/`confirm`/`prompt`.
- **Proper Icons Over Emojis:** Prefer `lucide-react` icons over inline emojis in app UI.

---

## 4. Receipt-First Workbench & Shareable Export Specifications

- **Receipt-First Workbench (Stage 4B):** Top compact context strip (Venue input + horizontal People strip; `Live Sync` moved inside Invite QR sheet), thermal receipt visible immediately above the fold (empty state offers calm `Scan paper bill` + `+ Add item` actions), single source of truth for Taxes / Service Charge / Discounts directly inside the tappable receipt summary footer, and bottom dock with rolling Grand Total + `Scan` / `+ Item` / `Settle` controls.
- **Shareable Single-Bill, Nudge & Trip Bento PNGs (`src/lib/bentoReceipt.ts`):** Theme-independent dark slate sawtooth ticket (`#152238 -> #111C2E` over `#070D19`, 28 teeth, perforated notches) embedding scannable UPI QRs for unsettled creditors. Stage 5B adds `exportTripBentoCard` summarizing Total Trip Spend, average per person, stops/categories, net balances, and consolidated transfers.
- **PDF Statements (`src/lib/pdf.ts`):** Crisp vector `[E=]kwly` header, Master Bill Breakdown, right-aligned Accounting Summary, Payments to Restaurant, Settlement Transactions with embedded UPI QR cards, and page-break-safe Individual Settlements. Stage 5B adds `exportTripToPDF` (Page 1: Executive Summary, Member Contribution Table, Consolidated Settlements + UPI QRs; Page 2+: Day-grouped or Continuous Stop breakdown).

---

## 5. Active Design & Accessibility Targets (Scheduled for Stage 4A–4B)

- **Font Loading (`AUD-33`):** Bundle `@fontsource-variable/inter` and unify `ekwly_theme` across legal pages.
- **Viewport Zoom & Motion (`AUD-31`, `AUD-14`):** Remove `maximum-scale=1, user-scalable=0` in `index.astro`, wrap app in `<MotionConfig reducedMotion="user">`, and remove `.premium-gradient-card::before` shine.
- **Dialog & Control Accessibility (`AUD-14`, `AUD-31`):** Add `role="dialog"`, `aria-modal`, `Escape` dismissal, and focus handling to `BottomSheet`, `SpotlightTour`, and `QrScannerModal`; add `aria-live="polite"` to `showToast`; use `useId()` in `BrandLogo`; fix clickable `<div>` cards with nested `<button>`s; replace inline `💡` in `SpotlightTour.tsx` with Lucide `Lightbulb`.
