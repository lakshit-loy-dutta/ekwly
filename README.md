# Ekwly (Private Repository)

> **Proprietary & Confidential — Internal Engineering Repository**  
> **Real-time collaborative bill splitter, Indian POS tax router, shared Hangouts & Vacations ledger, private `@username` circle & UPI settlement engine.**

Ekwly is an offline-capable, 120Hz-ready Progressive Web Application (PWA) and native Android/iOS application designed to eliminate the friction of splitting complex restaurant bills, group hangouts, and multi-day vacations in India. Optimized for both the **Solo Host ("Designated Treasurer")** and **Live Multiplayer Tables**, it natively models multi-bracket Indian taxation (Food GST, Alcohol VAT, Tobacco GST), cascading vs. independent service charges, POS round-off, 3-layer discounts, and fractional consumption.

---

## Core Architecture & Features

- **Receipt-First Live Workbench:** Thermal receipt visible immediately above the fold, 1-tap table population from Friends or cloud-synced Saved Squads, row-locked atomic tap-to-split dish rows, and tappable receipt-footer rules for Taxes, Service Charge, POS Round-Off, and 3-layer Discounts.
- **Shared Hangouts & Multi-Day Vacations:** Track cafe hops, day plans, and late nights on one continuous tab (**Hangouts**) or organize multi-day getaways day by day (**Vacations**), mixing itemized venue bills with multi-payer quick expenses and a consolidated group ledger.
- **Private `@username` Social Circle & Cloud Squads:** Exact `@username` / friend-code lookup, two-way friend requests with live Realtime badges, rotatable token-protected Friend QRs, shared activity previews, and cross-device cloud Saved Squads (`public.saved_squads`).
- **Universal Indian Tax Engine (`src/lib/mathEngine.ts`):** Supports **Model A (Cascading S.C.)**, **Model B (Independent Global Bracket S.C.)**, and **Model C (Untaxed S.C.)** with automatic CGST/SGST splitting, POS round-off matching, and Paisa Conservation.
- **Failsafe AI Magic Scan (`supabase/functions/scan-receipt`):** Client-side `<canvas>` short-edge compressed receipt OCR with live NDJSON streaming progress, automatic Gemini Flash-Lite → OpenRouter free vision fallback, deterministic tax-subset & POS round-off verification, 45s wall-clock cap, and fault attribution.
- **Free + Pro Personal Insights (`src/components/Analytics.tsx`):** Timeframe-filtered spend trends, top companions, Pro discounts/coupons savings tracker, Model A+B personal tax audit, venue surcharge overhead %, spending rhythm, and PDF/CSV Spend Statements.
- **Instant UPI, Host QR & WhatsApp Settlement:** Generates 1-tap `upi://pay` deep links, Host-screen dynamic UPI QR codes, shareable Bento Receipt Cards with embedded QRs, 1-tap WhatsApp payment nudges, Splitwise CSV imports, and itemized PDF statements.

---

## Tech Stack

- **Frontend:** Astro 7 (Static Output) + React 19 + TypeScript 6
- **Styling & Motion:** Tailwind CSS v4 + `@fontsource-variable/inter` + Framer Motion (4-tier 120Hz-safe glassmorphism)
- **Backend & Database:** Supabase (PostgreSQL + 18 RLS Tables + 11 Realtime Tables + Typed Deno Edge Functions)
- **Native Mobile Runtime:** Capacitor 8 (Android `.apk`/`.aab` & iOS `.ipa`, SHA-256 verified JS OTA updates)

---

## Local Development Setup (`pnpm` Only)

### 1. Install Dependencies

```bash
pnpm install
```

### 2. Environment Variables

Create a `.env` file in the root directory:

```env
PUBLIC_SUPABASE_URL=[https://your-project-id.supabase.co](https://your-project-id.supabase.co)
PUBLIC_SUPABASE_ANON_KEY=your-anon-key
```

### 3. Development & Quality Gates

```bash
# Start local dev server
pnpm dev

# Run full verification gate (35 unit tests, Astro check, ESLint, static build)
pnpm test && pnpm check && pnpm lint && pnpm build
```

### 4. Native Mobile Builds & Context Pack

```bash
# Build & sync native mobile bundle + auto-configure JDK 21, Android SDK, Manifest & Info.plist
pnpm run build:mobile

# Compile Android Debug / Release APK or Play Store AAB via Gradle
pnpm run build:apk
pnpm run build:apk-release
pnpm run build:aab

# Pack repository context & live Supabase schema for AI review
pnpm run pack
```

### Note on Private Repository Hosting (₹0 Cost)

- **Static Web Hosting:** GitHub Pages (with GitHub Pro / Student Pack) or Cloudflare Pages / Vercel Hobby for ₹0/month unlimited static hosting.
- **GitHub Actions Quota:** `.github/workflows/build-native.yml` runs on `v*` release tags and manual `workflow_dispatch` so macOS/Linux cloud builds never burn Actions minutes unnecessarily.

_© 2026 Lakshit Loy Dutta. All Rights Reserved._
