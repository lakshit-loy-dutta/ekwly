# Ekwly — Design System, Glassmorphism Hierarchy & 120Hz Motion Spec

> **Design Philosophy:** "Tactile Frosted Fintech" — Calm, crisp financial clarity with purposeful multi-tier glassmorphism over a subtle ambient azure canvas, paired with skeuomorphic thermal receipt tactility. Zero AI-template clichés.
> **Target Platforms:** Web PWA, Android Native (Capacitor 8, locked 120Hz), iOS Native (Capacitor 8), and Desktop/Tablet Split-Screen (Stage 8).

---

## 1. Color & Semantic Tokens (`src/styles/theme.css` & `components.css`)

| Semantic Token                      | Light Mode            | Dark Mode             | Usage                                        |
| :---------------------------------- | :-------------------- | :-------------------- | :------------------------------------------- |
| `--bg-page`                         | `#f5f8fc`             | `#050914`             | Root canvas & OS status/gesture bar sync     |
| `--bg-surface`                      | `#ffffff`             | `#0e1624`             | Inputs, opaque fallbacks                     |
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

## 2. 4-Tier 120Hz-Safe Glassmorphism System (`src/styles/components.css`)

A single fixed, non-animated `.ambient-mesh` behind `<main>` gives every translucent layer depth at zero scroll cost. **Strict GPU Budget:** Never render more than **3 simultaneous live `backdrop-filter` surfaces** in the viewport at once so mid-range Android devices stay locked at 120fps:

1. **Tier 1 — `.glass-chrome`:** True `backdrop-filter: blur(18px) saturate(170%)` reserved for the sticky top header (`AppHeader`).
2. **Tier 2 — `.glass-dock`:** Elevated floating capsule (`backdrop-filter: blur(22px) saturate(185%)` + top specular bevel) for `<BottomDock/>` (with the elevated `-mt-6` `w-14 h-14` primary **`+`** action button) and floating session/group action bars. All dock-hosted views enforce `pb-32` bottom clearance.
3. **Tier 3 — `.glass-hero` / `.glass-panel` (Focal Surfaces — Max 1 per Scrollable Viewport + Open `BottomSheet`):** True frosted glass reserved for the primary hero card (Balance Hero, Collection Tray, Group Ledger Hero, Auth Card) and modal `BottomSheet` drawers.
4. **Tier 4 — `.surface-card` (Translucent Pseudo-Glass — Zero Blur Cost):** Crisp translucent surfaces (`rgba(15, 24, 41, 0.78)` dark / `rgba(255, 255, 255, 0.88)` light + specular top inset hairline, **no `backdrop-filter`**) used for Circle Activity preview, 3-mode switchers, KPI tiles, and all scrollable list cards.

### Enforced Anti-Slop & Copy Standards

- **No dotted wallpaper backgrounds:** `.bg-grid-pattern` banned everywhere.
- **No infinite shine sweeps:** `.premium-gradient-card::before` `@keyframes shine` banned.
- **No `<Sparkles/>` spam:** Lucide `Sparkles` reserved strictly for the AI Magic Bill Scanner.
- **Show, Don't Tell Auth Hero:** Floating mini-receipt preview on `Auth.tsx` demonstrating Food GST vs. Bar VAT routing in 2 seconds.
- **Canonical All-Day Terminology (`src/lib/groupMeta.ts`):**
  - **`Bills`** (`Receipt`) — single restaurant/venue receipts.
  - **`Hangouts`** (`Compass`, `continuous`) — one running tab across stops (cafe hops, day plans, or late nights with no midnight split).
  - **`Vacations`** (`Calendar`, `by_day`) — organized day by day for multi-day getaways and holidays.

---

## 3. Locked 120Hz High-Refresh-Rate Rules

- **Native Android Display Mode Lock:** `MainActivity.java` selects the highest available `Display.Mode` (`preferredDisplayModeId`).
- **Zero Full-Screen Backdrop Blur During Sheet Slides:** `BottomSheet` scrims use pure opacity (`bg-black/62`) with zero `backdrop-blur`.
- **GPU-Composited Transforms Only:** Animate strictly `transform` (`translate`, `scaleX`, `scaleY`, `scale`) and `opacity`. Never animate `width`, `height`, or `transition-all`.
- **Memoized Hot Lists & Lazy QR Generation:** `ReceiptItemRow` is memoized (`React.memo`) with cached breakdowns; export QR PNGs are rendered lazily on click rather than mounted as hidden DOM `<svg>` trees.
- **BrandLoader 4-State Choreography (`BrandLoader.tsx` & `SuccessPulse.tsx`):** `lockin`, `equalizer`, `scan`, and `success`.
- **Zero-Re-Render Rolling Counters & Tabular Numerals:** `<AnimatedNumber/>` updates `textContent` directly in `requestAnimationFrame` with `tabular-nums`.

---

## 4. Accessibility & Cross-Platform Parity Standards

- **Typography (`AUD-33`):** `@fontsource-variable/inter` bundled locally; `ekwly_theme` unified across all `.astro` pages (including `LegalLayout.astro` reused by `delete-account.astro`).
- **Zoom, Reduced Motion & Error Recovery:** Pinch-to-zoom enabled (`index.astro`), `<MotionConfig reducedMotion="user">`, root `<ErrorBoundary>` recovery UI.
- **Dialogs, Live Regions & Avatars:** `BottomSheet`, `SpotlightTour`, and `QrScannerModal` implement `role="dialog"`, `aria-modal="true"`, and `Escape` dismissal; `showToast` uses `role="status"` + `aria-live="polite"`; all avatars render through `<UserAvatar/>` with `referrerPolicy="no-referrer"` and initials fallback.
