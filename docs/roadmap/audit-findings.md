# Ekwly — Master Codebase & Security Audit Findings (`AUD-01` – `AUD-33`)

> **Last Verified:** December 1, 2026 (Stages 0–6 Engineering Complete; 23/23 Tests, 0 Type Errors, 0 ESLint Errors/Warnings)

## P0 — Critical Security, Billing, OCR & App-Breaking Defects

- [x] **AUD-01 (CRITICAL — Billing/Webhook):** Server-signed `create-razorpay-order`, `payment_events` idempotency, constant-time HMAC-SHA256, and profile rollback on failure. _(Stage 1C)_
- [x] **AUD-02 (CRITICAL — RLS/RBAC):** `session_participants`, `session_secrets`, `create_session_room` / `join_session_with_pin`, `trips` / `trip_participants` / `trip_secrets`, own-row `profiles` RLS + safe profile RPCs, immutable-column triggers, and revoked `anon` table grants. _(Stage 2 & Stage 5A)_
- [x] **AUD-03 (CRITICAL — Quota Trigger):** Billing/quota columns locked to `service_role` in `protect_profile_billing_columns()`; 300/mo Pro fair-use ceiling added in `consume_ai_scan_quota`. _(Stage 1A & Stage 6B)_
- [x] **AUD-04 + AUD-23 (CRITICAL — Admin RPC / Client Cron):** `prune_stale_data()` locked to `service_role`; browser cron removed. _(Stage 1A)_
- [x] **AUD-05 (CRITICAL — Realtime):** All 11 live session & trip tables published to `supabase_realtime` (`REPLICA IDENTITY FULL`). _(Stage 1A & Stage 5A)_
- [x] **AUD-16 (CRITICAL — OTA CI/CD):** Dedicated `CAPACITOR_BUILD=true` root `/` OTA bundle with CI assertions & quality gates. _(Stage 1D)_
- [x] **AUD-24 (CRITICAL — OCR Edge Function):** `scan-receipt` hardened with 3-model cascade (`gemini-3.5-flash-lite` → `3.1-flash-lite` → `4-hydrogen` → `3.8-flash`), `32768` output budget, `AbortController` timeouts, anonymous blocking (`403`), venue priors, CGST/SGST merge, meet-in-the-middle tax subset solver, POS round-off preservation, and Pass 2 self-correction. _(Stages 1B, 4B, 5A, 6B)_
- [x] **AUD-17 (HIGH — DB Corruption):** Additive `addTaxPresetsBatchToDB` in `MagicScanner.tsx`. _(Stage 1B)_
- [x] **AUD-26 (HIGH — PWA/Capacitor):** Workbox SW gated off native Capacitor builds with virtual stubs and split `PwaUpdater`. _(Stage 1D)_
- [x] **AUD-25 (CRITICAL — Native Auth):** PKCE flow enabled in `supabase.ts`, native Google OAuth routed via `@capacitor/browser` + `com.ekwly.app://auth-callback`, `appUrlOpen` callback handler wired in `AppRouter.tsx`, and `additional_redirect_urls` updated in `supabase/config.toml`. _(Stage 6A — verify URL in Supabase Dashboard before release)_

## P1 — High-Priority Reliability, Native Compliance & UX Defects

- [x] **AUD-06 (HIGH — Privacy/Cascade):** `sessions.host_id` & `trips.host_id` set to `ON DELETE SET NULL`. _(Stage 2 & Stage 5A)_
- [x] **AUD-11 (HIGH — DB Hardening):** Revoked `TRUNCATE`/`TRIGGER`/`REFERENCES`/`MAINTAIN`, revoked `venues` write grants from `anon`/`authenticated`, and scoped `search_venue_items`. _(Stage 1A & Stage 5A)_
- [x] **AUD-20 (HIGH — Authz UI/Privacy):** Host-gated member controls, `?p=` URL stripping, and `search_public_profiles` PII stripping. _(Stage 2)_
- [x] **AUD-07 (HIGH — Offline/Mutations):** ID-keyed `offlineQueue.ts` with retry cap & rollbacks, plus atomic Stage 3B & Stage 5A RPCs. _(Stage 3 & Stage 5A)_
- [x] **AUD-08 (HIGH — Base-Path Bug):** Fixed `LegalLayout.astro` regex and `privacy.astro` base-aware link. _(Stage 3)_
- [ ] **AUD-09 (HIGH — Store Compliance):** Native `mailto:` bypass removed in Stage 1C and native checkout safely gated; integrate Google Play Billing / StoreKit 2 when merchant accounts are ready. _(Pre-Launch)_
- [ ] **AUD-10 (HIGH — Native Security/Insets):** Hardcoded keystore password removed & Android cutout + IME insets fixed in `configure-native.mjs`; complete physical Android 14–16 & iOS device verification. _(Pre-Launch)_
- [x] **AUD-18 (HIGH — Session Race/UUID):** Eliminated mount-time room creation race and `'tx-1'` fallbacks. _(Stage 3)_
- [x] **AUD-19 (HIGH — Router Freeze/Leak):** Fixed stale `user` closure, `?s=`/`?t=` reload flow, and Capacitor listener disposal guards. _(Stage 3 & Stage 6A)_
- [x] **AUD-27 (HIGH — Domain Math):** Fixed `isScApplicable`, full-precision accumulation, 100%-claim Paisa Conservation guard, `roundOffOverride`, unified `minimizeBalances`, and `tripMath` (23 passing Vitest tests). _(Stages 3, 4A, 5A, 5B)_
- [x] **AUD-28 (HIGH — Native Exports):** Added `@capacitor/filesystem` + `@capacitor/share` native export adapter in `src/lib/fileExport.ts` covering PDFs, Bento Cards, and CSVs. _(Stage 6A)_
- [x] **AUD-29 (HIGH — Ledger Loop/Wildcards):** Guarded `Ledger.tsx` auto-settle, escaped `.ilike`, and deployed atomic `import_splitwise_balances`. _(Stage 3)_
- [x] **AUD-30 (HIGH — Home/Profile UX):** Joined rooms & cloud Trips on `Home.tsx`, `<ConfirmSheet>`, UPI validation, and `ekwly_*` wipe on account deletion. _(Stage 3 & Stage 5B)_
- [x] **AUD-31 (HIGH — WCAG AA):** Removed `user-scalable=0`, removed `.premium-gradient-card::before` shine & `.bg-grid-pattern`, and added `aria-live="polite"` to `showToast`. _(Stage 4A)_
- [x] **AUD-12 & AUD-21 (MEDIUM — UI/Hook Bugs):** Fixed `Payments` focus jitter, rule drawer memoization, 10s wake throttle, `QrScannerModal` refs, and ID-based breakdowns. _(Stage 3)_

## P2 — Performance, Tooling, Accessibility & Maintainability

- [x] **AUD-32 (MEDIUM — Tooling/Linting):** ESLint 10 flat config, `@astrojs/check`, `typescript@^6.0.3`, 0 errors and 0 warnings across the entire codebase. _(Stage 0, 2 & 6A)_
- [x] **AUD-14 (MEDIUM — A11y & Motion):** Dialog ARIA + `Escape` + focus restoration, `useId()` in `BrandLogo`, `<MotionConfig reducedMotion="user">`, semantic buttons, Lucide icons over emojis. _(Stage 4A–4B)_
- [x] **AUD-13 (MEDIUM — SQL Indexes & Analytics):** Added `idx_claims_member_id`, `idx_sessions_venue_name_norm`, dropped redundant `idx_sessions_host_id`, added `CHECK` constraints, and moved `Analytics` category audit into `get_personal_category_audit()` SQL RPC. _(Stage 5A & Stage 6B)_
- [x] **AUD-15 (MEDIUM — Maintainability):** Revoked blob URLs via `fileExport.ts`, decomposed all monolithic components, and eliminated all 24 `no-explicit-any` ESLint warnings. _(Stage 4 & Stage 6A)_
- [x] **AUD-22 (MEDIUM — Network Efficiency):** Batched `assignSinglePayer`, deduplicated entitlement fetches (`entitlements.ts` + `razorpay.ts` invalidation), and consolidated `Friends` dossier into `get_friend_dossier()` SQL RPC. _(Stages 3, 4A, 5A, 6B)_
- [x] **AUD-33 (MEDIUM — Typography & Hydration):** Bundled `@fontsource-variable/inter`, unified `ekwly_theme` across all `.astro` pages, removed dead `.toggle-label`, and unified `PwaUpdater` into a single React root inside `AppRouter.tsx`. _(Stage 4A & Stage 6B)_
