# Ekwly — System Architecture Overview

> **Status:** Post-Stage 6C Verified State (December 2, 2026) — Entering Stage 7 (Failsafe OCR, Update Pipeline, 120Hz Glassmorphism & UX Polish)
> **App ID:** `com.ekwly.app` (`v1.0.0`, `versionCode: 10000`)
> **Core Constraint:** ₹0 Hosting & Operational Cost Architecture + Locked 120Hz Frame-Rate Budget + Cross-Platform Parity (PWA, Android, iOS)

---

## 1. Purpose & Core Capabilities

Ekwly is a cross-platform (Web PWA, Android, iOS) collaborative dining bill-splitting, Indian POS multi-bracket tax routing, shared trip/night-out ledger, and UPI settlement application.

- **Solo-Host First & Live Multiplayer:** Supports single-device "Designated Treasurer" workflows with dormant WebSockets, scaling on demand to live QR multiplayer (`useSessionSync.ts`, `useTrip.ts`) backed by all 11 Realtime-enabled tables.
- **Receipt-First Split Workbench (`src/components/session/`):** Modular receipt-first layout (`SessionContextBar`, `ThermalReceiptCard`, `ReceiptItemRow`, `AddItemSheet`, `TableRosterSheet`, `rules/*` including `RoundOffSheet`) modeling Food GST, Alcohol VAT, Sin/Tobacco GST, cascading vs. independent Service Charges, custom POS round-off, and 3-layer discounts (`src/lib/mathEngine.ts`).
- **First-Class Shared Trips & Midnight-Safe Night Outs (`src/components/trips/`):** Unified-ledger multi-day Trips (`by_day`) and midnight-safe continuous Night Outs (`continuous`), multi-payer `QuickExpenseSheet`, persistent crew rosters (`TripCrewSheet`), dedicated `TripLedgerTab`, `?t=` invite QRs, and revamped Trip PDF + Bento Card exports (`src/lib/tripExports.ts`).
- **Failsafe AI Magic Bill Scanner (`supabase/functions/scan-receipt`):** Short-edge compressed thermal OCR backed by a zero-storage Deno Edge Function with deterministic Indian POS math verification, CGST/SGST merge, meet-in-the-middle tax subset solver, POS round-off preservation, and Pass 2 self-correction. Stage 7A upgrades it to a cross-provider pipeline (Gemini Flash-Lite → OpenRouter Vision fallback).
- **Smart UPI & Native Exports:** NPCI `upi://pay` deep links, Host-screen UPI QRs, smart per-transfer pre-filled (1–4) vs. open-amount (5+) UPI QRs on Bento Cards (`bentoReceipt.ts`, `tripExports.ts`) and jsPDF statements (`pdf.ts`), delivered through `fileExport.ts` supporting Web Share, desktop download, and native `@capacitor/filesystem` + `@capacitor/share`.

---

## 2. Verified Technology Stack (`package.json`)

| Layer                 | Technology & Version                                                                                                                                      | Notes                                                                                                                                                                         |
| :-------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Frontend Shell**    | Astro `^7.4.13` (`output: 'static'`) + React `^19.3.1`                                                                                                    | Single React root (`<AppRouter client:only="react"/>` hosting `<PwaUpdater/>`); static legal routes (opened via `@capacitor/browser` on native)                               |
| **Styling & Motion**  | Tailwind CSS `^4.3.5` (`@tailwindcss/vite`) + `@fontsource-variable/inter` + Framer Motion `^13.5.1` + Lucide React `^1.79.0`                             | 4-tier glassmorphic hierarchy + ambient light mesh (Stage 7B); `<MotionConfig reducedMotion="user">`                                                                          |
| **Backend Platform**  | Supabase (`@supabase/supabase-js ^2.119.2`, PKCE auth flow)                                                                                               | PostgreSQL (16 RLS tables) + Realtime (11 tables) + Auth (Google, Email OTP, Anonymous) + 3 Deno Edge Functions (`scan-receipt`, `create-razorpay-order`, `razorpay-webhook`) |
| **Native Wrapper**    | Capacitor `^8.6.3` (`android`, `ios`, `app`, `browser`, `camera`, `filesystem`, `share`, `@capacitor-mlkit/barcode-scanning`, `@capgo/capacitor-updater`) | TLS enforced (`cleartext: false`); PKCE deep-link `com.ekwly.app://auth-callback`; Android Gradle `8.14.3` / AGP `8.13.0` / SDK `36` / minSdk `24` / JDK `21`; iOS `15.0`     |
| **Exports & QR**      | `jspdf ^4.2.1`, `jspdf-autotable ^5.0.9`, `react-qr-code ^2.2.0`, `html5-qrcode ^2.3.8`                                                                   | Dynamic ESM imports; unified `fileExport.ts` with native share sheet & instant button spinners                                                                                |
| **Tooling & Testing** | Node `24` (`.nvmrc`), `pnpm` v12, TypeScript `^6.0.3`, Vitest `^5.1.2`, ESLint `10` (`eslint.config.mjs`), `@astrojs/check`, Prettier `^3.10.1`           | 23 unit tests across 4 suites; 0 `astro check` errors/warnings/hints; 0 ESLint errors; 0 ESLint warnings                                                                      |

---

## 3. System & Trust Boundary Architecture

```mermaid
flowchart TB
  subgraph Clients["Client Environments (Untrusted Boundary)"]
    WEB["Browser & Installed PWA<br/>(GitHub Pages /ekwly/ + Workbox SW)"]
    NAT["Android & iOS Capacitor 8 WebView<br/>(https://localhost/ — Zero SW)"]
    LS["localStorage<br/>(offlineQueue, squads, theme, OTA SHA)"]
    MEM["swrCache (In-Memory Map) + React Context"]
  end

  subgraph Native["Native Bridges"]
    BRW["@capacitor/browser (PKCE OAuth & Legal Pages)"]
    FS["@capacitor/filesystem + @capacitor/share"]
    MLKIT["@capacitor-mlkit/barcode-scanning"]
    CAM["@capacitor/camera"]
    OTA["@capgo/capacitor-updater (JS OTA) + GitHub Releases (APK Binary)"]
    BAR["MainActivity.java (EkwlyNativeBar, Cutout/IME Insets & 120Hz Mode)"]
  end

  subgraph Supabase["Supabase Platform (Trusted Boundary)"]
    AUTH["Supabase Auth (PKCE Google, OTP, Anonymous)"]
    API["PostgREST API (Participant-Scoped RLS + RPCs)"]
    RT["Supabase Realtime (All 11 Live Tables)"]
    EF_SCAN["Edge Function: scan-receipt<br/>(Gemini Flash-Lite -> OpenRouter Vision Fallback)"]
    EF_ORD["Edge Function: create-razorpay-order"]
    EF_RZP["Edge Function: razorpay-webhook (Idempotent)"]
    PG[("PostgreSQL + pg_trgm + RLS + Triggers")]
  end

  WEB --> MEM
  NAT --> MEM
  NAT --> Native
  MEM <--> LS
  Clients -->|JWT + Anon Key| AUTH
  Clients -->|CRUD & Safe RPCs| API
  Clients -.->|Lazy WS| RT
  Clients -->|Invoke| EF_SCAN
  WEB -->|Invoke| EF_ORD
  API --> PG
  RT --> PG
  EF_SCAN -->|service_role quota RPC| PG
  EF_RZP -->|service_role + payment_events| PG
```

---

## 4. Build, CI/CD & 2-Tier Native Update Architecture

- **Web PWA & JS OTA Pipeline (`.github/workflows/deploy.yml`):** Runs `pnpm test`, `pnpm check`, and `pnpm lint`; builds dedicated `CAPACITOR_BUILD=true` root `/` OTA zip + SHA-256 `version.json` (carrying `minNativeBuild`, `latestNativeBuild`, and `apkUrl` starting in Stage 7A), then deploys `/ekwly/` Web PWA to GitHub Pages.
- **Native Binary Builds (`.github/workflows/build-native.yml` & `scripts/configure-native.mjs`):** Syncs metadata, manifests, vector icons, and compiles signed Android APK/AAB (direct distribution via GitHub Releases or Play Store) and iOS IPA (TestFlight / App Store).
