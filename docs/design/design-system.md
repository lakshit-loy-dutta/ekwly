# Ekwly — Design System, Glassmorphism Hierarchy & 120Hz Motion Spec

> **Design Philosophy:** "Tactile Frosted Fintech" — Calm, crisp financial clarity with purposeful multi-tier glassmorphism over a subtle ambient azure canvas, paired with skeuomorphic thermal receipt tactility. Zero AI-template clichés.
> **Target Platforms:** Web PWA, Android Native (Capacitor 8, locked 120Hz), iOS Native (Capacitor 8).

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

Glass only reads as glass when subtle light sits behind it to refract. A single fixed, non-animated ambient radial light mesh behind `<main>` gives every translucent layer real depth at zero scroll cost:

1. **Tier 1 — `.glass-chrome`:** True `backdrop-filter: blur(18px) saturate(170%)` reserved for the sticky top header (`AppRouter.tsx`).
2. **Tier 2 — `.glass-dock`:** Elevated floating capsule (`backdrop-filter: blur(22px) saturate(180%)` + top specular bevel) for `<BottomDock/>` and floating session/trip action bars.
3. **Tier 3 — `.glass-panel` (Focal Anchor Surfaces — Stage 7B):** True frosted glass (`blur(14px)` + specular top highlight) applied selectively to 3–4 anchor surfaces per screen: Balance Hero card, Auth card, Quick Action tiles, 3-mode switcher track, KPI cards, and `BottomSheet` drawer panels.
4. **Tier 4 — `.surface-card` (Scrolling List Cards):** Translucent pseudo-glass (`rgba(16, 25, 42, 0.78)` dark / `rgba(255, 255, 255, 0.86)` light + sharp specular hairline, **zero `backdrop-filter`**) so long scrollable lists refract the ambient mesh while staying locked at 120fps.

### Enforced Anti-Slop Rules

- **No dotted wallpaper backgrounds:** `.bg-grid-pattern` banned everywhere.
- **No infinite shine sweeps:** `.premium-gradient-card::before` `@keyframes shine` banned.
- **No `<Sparkles/>` spam:** Lucide `Sparkles` reserved strictly for the AI Magic Bill Scanner.
- **No AI marketing badge rows:** Feature pill strips on `Auth.tsx` replaced with a tactile floating mini-receipt preview (Stage 7C).
- **Compact editorial headers & plain-English copy:** Left-aligned headers; human labels (`Trip` vs. `Night Out`, `Who's coming?`) instead of database jargon or raw `#MX4TVA` room slugs.

---

## 3. Locked 120Hz High-Refresh-Rate Rules

- **Native Android Display Mode Lock (Stage 7B):** `MainActivity.java` requests the highest available `Display.Mode` (`preferredDisplayModeId`) so OEM ROMs do not throttle WebView animations down to 60Hz between touches.
- **Zero Full-Screen Backdrop Blur During Sheet Slides:** `BottomSheet` scrims use pure opacity (`bg-black/60`) with zero `backdrop-blur` so mobile GPUs never re-blur 1080×2400 pixels every 8.33ms.
- **GPU-Composited Transforms Only:** Animate strictly `transform` (`translate`, `scaleX`, `scale`) and `opacity`. Never animate `width`, `height`, or `transition-all` on progress bars, indicators, toasts, or SVG attributes.
- **BrandLoader 4-State Choreography (`BrandLoader.tsx`):** `lockin` (boot & room entry), `equalizer` (ledger/trip rebalancing & exports), `scan` (OCR), and `success` (brief confirmation overlay on lock/settle/import).
- **Zero-Re-Render Rolling Counters & Tabular Numerals:** `<AnimatedNumber/>` updates `textContent` directly in `requestAnimationFrame` with `tabular-nums`.
- **Proper Icons & Native Dialogs:** Always use `lucide-react` icons over inline emojis and `<ConfirmSheet/>`/`<BottomSheet/>`/`showToast` over browser dialogs.

---

## 4. Accessibility & Cross-Platform Parity Standards

- **Typography (`AUD-33`):** `@fontsource-variable/inter` bundled locally; `ekwly_theme` unified across all `.astro` pages.
- **Zoom & Reduced Motion (`AUD-31`, `AUD-14`):** Pinch-to-zoom enabled (`index.astro`); app wrapped in `<MotionConfig reducedMotion="user">`.
- **Dialogs, Live Regions & Avatars (`AUD-14`, `AUD-31`):** `BottomSheet`, `SpotlightTour`, and `QrScannerModal` implement `role="dialog"`, `aria-modal="true"`, and `Escape` dismissal; `showToast` uses `role="status"` + `aria-live="polite"`; all user avatars render through `<UserAvatar/>` with `referrerPolicy="no-referrer"` and initials fallback.
