# Ekwly — System Architecture Overview

> **Status:** `v1.0.0` Release Candidate (December 3, 2026 — Stage 8 Complete)
> **App ID:** `com.ekwly.app` (`v1.0.0`, `versionCode: 10000`)
> **Core Constraint:** ₹0 Hosting & Operational Cost Architecture + Locked 120Hz Frame-Rate Budget + Cross-Platform Parity (Web PWA, Desktop Split-Screen, Android, iOS)

---

## 1. Purpose & Core Capabilities

Ekwly is a cross-platform (Web PWA, Desktop, Android, iOS) collaborative dining bill-splitting, Indian POS multi-bracket tax routing, shared **Hangout & Vacation** ledger, private `@username` dining circle, and UPI settlement application.

- **Solo-Host First & Live Multiplayer:** Supports single-device "Designated Treasurer" workflows with dormant WebSockets, auto-escalating to live multiplayer (`useSessionSync.ts`, `useTrip.ts`) whenever a room/group is shared or joined by another linked Ekwly user, backed by row-locked atomic claim mutations (`toggle_item_claim`) across all 11 Realtime-enabled tables.
- **Receipt-First Split Workbench (`src/components/session/`):** Modular receipt-first layout (`SessionContextBar`, `ThermalReceiptCard`, memoized `ReceiptItemRow`, `AddItemSheet`, `TableRosterSheet`, `rules/*` including `RoundOffSheet`) scaling cleanly from mobile to a 2-column desktop split-screen (`max-w-5xl lg:grid-cols-12`), modeling Food GST, Alcohol VAT, Sin/Tobacco GST, cascading vs. independent Service Charges, custom POS round-off, and 3-layer discounts (`src/lib/mathEngine.ts`).
- **Shared Hangouts & Multi-Day Vacations (`src/components/trips/`):** Unified-ledger continuous **Hangouts** (`continuous` — one running tab with no midnight split) and day-by-day **Vacations** (`by_day`), multi-payer `QuickExpenseSheet`, persistent crew rosters (`TripCrewSheet` + shared `MemberHandlePicker`), dedicated `TripLedgerTab` (side-by-side on desktop), `?t=` invite QRs, and Group PDF + Bento Card exports (`src/lib/tripExports.ts`).
- **Privacy-First Mini Social Circle (`src/components/Friends.tsx`):** Single-RPC `get_social_graph()` powering user-chosen `@username` handles, two-way friend requests with live `BottomDock` badge, rotatable token-protected Friend QR invites (`?add_friend=&k=`), shared activity feed preview on Home, cloud-synced Saved Squads (`public.saved_squads`), and 1-tap "Split with Friend" launches.
- **Failsafe Streaming AI Magic Bill Scanner (`supabase/functions/scan-receipt`):** Short-edge compressed thermal OCR backed by a zero-storage Deno Edge Function with live NDJSON progress streaming, Gemini Flash-Lite -> OpenRouter (`openrouter/free`) cross-provider fallback, 45s wall-clock cap + `req.signal` abort propagation, deterministic Indian POS tax-subset solver, POS round-off preservation, Pass 2 self-correction, and fault attribution.
- **Free + Pro Personal Insights (`src/components/Analytics.tsx` & `src/lib/insightsExport.ts`):** Single-RPC `get_personal_insights(p_days)` powering timeframe filters (`30D | 90D | All`), 6-month spend trends, top companions, Pro discounts/coupons savings tracker, Model A+B personal tax & category audit, case-insensitive venue surcharge overhead %, spending rhythm, and CSV/PDF Spend Statements.
- **Smart UPI & Native Exports:** NPCI `upi://pay` deep links, Host-screen UPI QRs, lazy on-demand QR generation (`src/lib/qrCanvas.ts`), smart per-transfer pre-filled (1–4) vs. open-amount (5+) UPI QRs on Bento Cards and jsPDF statements, delivered via `fileExport.ts` supporting Web Share, desktop download, and native `@capacitor/filesystem` + `@capacitor/share`.

---

## 2. Verified Technology Stack (`package.json`)

| Layer                 | Technology & Version                                                                                                                                      | Notes                                                                                                                                                                               |
| :-------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Frontend Shell**    | Astro `^7.4.13` (`output: 'static'`) + React `^19.3.1`                                                                                                    | Single React root (`<AppRouter client:only="react"/>` decomposed into `src/components/router/*`, `<ErrorBoundary>`, & `<PwaUpdater/>`); static legal routes via `LegalLayout.astro` |
| **Styling & Motion**  | Tailwind CSS `^4.3.5` (`@tailwindcss/vite`) + `@fontsource-variable/inter` + Framer Motion `^13.5.1` + Lucide React `^1.84.0`                             | 4-tier 120Hz-safe glassmorphism (<=3 live blur layers per viewport) + fixed `.ambient-mesh`; `<MotionConfig reducedMotion="user">`                                                  |
| **Backend Platform**  | Supabase (`@supabase/supabase-js ^2.119.2`, PKCE auth flow, generated `database.types.ts`)                                                                | PostgreSQL (18 RLS tables incl. `saved_squads` & `pin_attempt_logs`) + Realtime (11 tables) + Auth (Google, Email OTP, Anonymous) + 3 typed Deno Edge Functions                     |
| **Native Wrapper**    | Capacitor `^8.6.3` (`android`, `ios`, `app`, `browser`, `camera`, `filesystem`, `share`, `@capacitor-mlkit/barcode-scanning`, `@capgo/capacitor-updater`) | TLS enforced (`cleartext: false`); PKCE deep-link `com.ekwly.app://auth-callback`; Android Gradle `8.14.3` / AGP `8.13.0` / SDK `36` / minSdk `24` / JDK `21`; iOS `15.0`           |
| **Exports & QR**      | `jspdf ^4.2.1`, `jspdf-autotable ^5.0.9`, `react-qr-code ^2.2.0`, `html5-qrcode ^2.3.8`                                                                   | Dynamic ESM imports; unified `fileExport.ts` with native share sheet & lazy on-demand QR generation (`qrCanvas.ts`)                                                                 |
| **Tooling & Testing** | Node `24` (`.nvmrc`), `pnpm` v12, TypeScript `^6.0.3`, Vitest `^5.1.2`, ESLint `10` (`eslint.config.mjs`), `@astrojs/check`, Prettier `^3.10.1`           | 35 passing tests across 7 Vitest suites (`mathEngine`, `tripMath`, `splitwiseCsv`, `utils`, `offlineQueue`, `entitlements`, `validators`); 0 type errors, 0 ESLint errors/warnings  |

---

## 3. System & Trust Boundary Architecture

```mermaid
flowchart TB
  subgraph Clients["Client Environments (Untrusted Boundary)"]
    WEB["Browser & Installed PWA<br/>(GitHub Pages /ekwly/ + Workbox SW)"]
    NAT["Android & iOS Capacitor 8 WebView<br/>(https://localhost/ — Zero SW)"]
    LS["localStorage (storage.ts)<br/>(offlineQueue RPC+CRUD, theme, OTA SHA)"]
    MEM["swrCache (cacheKeys.ts) + React Context"]
  end

  subgraph Native["Native Bridges"]
    BRW["@capacitor/browser (PKCE OAuth & Legal Pages)"]
    FS["@capacitor/filesystem + @capacitor/share"]
    MLKIT["@capacitor-mlkit/barcode-scanning"]
    CAM["@capacitor/camera"]
    OTA["@capgo/capacitor-updater (SHA-256 JS OTA) + GitHub Releases (Signed APK)"]
    BAR["MainActivity.java (EkwlyNativeBar, Cutout/IME Insets & 120Hz Mode)"]
  end

  subgraph Supabase["Supabase Platform (Trusted Boundary)"]
    AUTH["Supabase Auth (PKCE Google, OTP, Anonymous)"]
    API["PostgREST API (Participant-Scoped RLS + Atomic RPCs)"]
    RT["Supabase Realtime (All 11 Live Tables)"]
    EF_SCAN["Edge Function: scan-receipt<br/>(45s Budget NDJSON: Gemini -> OpenRouter Free)"]
    EF_ORD["Edge Function: create-razorpay-order"]
    EF_RZP["Edge Function: razorpay-webhook (Idempotent + Order Verified)"]
    PG[("PostgreSQL + pg_trgm + RLS + Triggers")]
  end

  WEB --> MEM
  NAT --> MEM
  NAT --> Native
  MEM <--> LS
  Clients -->|JWT + Anon Key| AUTH
  Clients -->|CRUD & Safe RPCs| API
  Clients -.->|Auto-Escalating WS| RT
  Clients -->|Invoke| EF_SCAN
  Clients -->|Invoke (Web / Direct APK)| EF_ORD
  API --> PG
  RT --> PG
  EF_SCAN -->|service_role quota RPC| PG
  EF_RZP -->|service_role + payment_events| PG
```

---

## 4. Build, CI/CD & 2-Tier Native Update Architecture

- **Web PWA & JS OTA Pipeline (`.github/workflows/deploy.yml`):** Runs `pnpm test`, `pnpm check`, and `pnpm lint`; builds dedicated `CAPACITOR_BUILD=true` root `/` OTA zip + SHA-256 `version.json` (`minNativeBuild`, `latestNativeBuild`, `sha256`, `apkUrl`), verified by `PwaUpdater.tsx` before activation, then deploys `/ekwly/` Web PWA to GitHub Pages.
- **Native Binary Builds (`.github/workflows/build-native.yml` & `scripts/configure-native.mjs`):** Syncs metadata, manifests, vector icons, and compiles signed Android APK (auto-published to GitHub Releases on `v*` tags) / Play Store AAB (`VITE_NATIVE_STORE_BUILD=true`) and iOS IPA (`VITE_NATIVE_STORE_BUILD=true`).
