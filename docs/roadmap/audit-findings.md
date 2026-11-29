# Ekwly — Master Codebase & Security Audit Findings (`AUD-01` – `AUD-33`)

> **Last Verified:** November 29, 2026 (Stages 0–3 Completed & Verified Against Live Production)

## P0 — Critical Security, Billing, OCR & App-Breaking Defects

- [x] **AUD-01 (CRITICAL — Billing/Webhook):** Added server-signed `create-razorpay-order` Edge Function, `payment_events` idempotency table, exact `amountPaise` + `INR` + `order_id` verification, constant-time HMAC-SHA256, and profile rollback on failure. _(Stage 1C)_
- [x] **AUD-02 (CRITICAL — RLS/RBAC):** Implemented `session_participants`, `session_secrets` (PIN isolation), `create_session_room` / `join_session_with_pin`, own-row `profiles` RLS + `search_public_profiles` / `get_related_profiles` RPCs, and immutable-column triggers on `ledger` and `members`; revoked `anon` table grants. _(Stage 2)_
- [x] **AUD-03 (CRITICAL — Quota Trigger):** Locked `pro_expires_at`, `ai_scans_used`, and `last_scan_reset` exclusively to `service_role` in `protect_profile_billing_columns()`. _(Stage 1A)_
- [x] **AUD-04 + AUD-23 (CRITICAL — Admin RPC / Client Cron):** Revoked `prune_stale_data()` from `authenticated` (now `service_role` only) and removed client browser cron from `AppRouter.tsx`. _(Stage 1A)_
- [x] **AUD-05 (CRITICAL — Realtime):** Added `sessions`, `items`, `members`, `claims`, `tax_presets`, and `ledger` (`REPLICA IDENTITY FULL`) to `supabase_realtime`. _(Stage 1A)_
- [x] **AUD-16 (CRITICAL — OTA CI/CD):** Split `deploy.yml` to build a dedicated `CAPACITOR_BUILD=true` root `/` OTA bundle (asserting zero `/ekwly/_astro/` paths & zero `sw.js`), added `pnpm check` & `pnpm lint` CI gates, and wired `PUBLIC_RAZORPAY_KEY_ID`. _(Stage 1D)_
- [x] **AUD-24 (CRITICAL — OCR Edge Function):** Upgraded `scan-receipt` to `gemini-4-hydrogen` (`x-goog-api-key`, `MEDIA_RESOLUTION_HIGH`, `thinkingLevel: HIGH`, image-first), blocked anonymous users (`403`), enforced size/MIME/context limits, wired atomic `consume_ai_scan_quota` / `refund_ai_scan_quota` RPCs, added venue DB lookup + CGST/SGST reconciliation + Pass 2 math self-correction, and upgraded `MagicScanner.tsx` short-edge compression (`1400×3000`, `URL.createObjectURL`). _(Stage 1B)_
- [x] **AUD-17 (HIGH — DB Corruption):** Replaced destructive `replaceTaxPresetsInDB` in `MagicScanner.tsx` with additive `addTaxPresetsBatchToDB` (split-aware matching). _(Stage 1B)_
- [x] **AUD-26 (HIGH — PWA/Capacitor):** Disabled `AstroPWA` & `sitemap()` on `CAPACITOR_BUILD=true` with virtual module stubs, split `PwaUpdater.tsx` into web vs. native updaters, and removed duplicate `<link rel="manifest">` in `index.astro`. _(Stage 1D)_
- [ ] **AUD-25 (CRITICAL — Native Auth):** Deep-link intent/URL scheme patched in `configure-native.mjs`; still needs Supabase Auth `additional_redirect_urls` + `@capacitor/browser` PKCE callback handler in `Auth.tsx`/`AppRouter.tsx`. _(Stage 6)_

## P1 — High-Priority Reliability, Native Compliance & UX Defects

- [x] **AUD-06 (HIGH — Privacy/Cascade):** Changed `sessions.host_id` FK from `ON DELETE CASCADE` to `ON DELETE SET NULL`. _(Stage 2)_
- [x] **AUD-11 (HIGH — DB Hardening):** Revoked `TRUNCATE`/`TRIGGER`/`REFERENCES`/`MAINTAIN` from `anon`/`authenticated`, dropped redundant `venues_name_key`, and scoped `search_venue_items` to locked sessions for `authenticated`. _(Stage 1A)_
- [x] **AUD-20 (HIGH — Authz UI/Privacy):** Gated host-only member add/remove UI in `ReceiptWorkbench.tsx`, stripped `?p=` from browser URLs after joining, and stripped `upi_id` from global profile search via `search_public_profiles`. _(Stage 2)_
- [x] **AUD-07 (HIGH — Offline/Mutations):** Hardened `offlineQueue.ts` (ID-keyed tasks, `{ error }` checks, retry cap, concurrent write preservation), added `{ error }` rollbacks across `useSessionMutations.ts`, and deployed atomic `replace_session_ledger`, `unlock_session_room`, and `replace_session_tax_presets` RPCs. _(Stage 3)_
- [x] **AUD-08 (HIGH — Base-Path Bug):** Fixed `LegalLayout.astro` trailing-slash regex and replaced hardcoded `/ekwly/delete-account` in `privacy.astro`. _(Stage 3)_
- [ ] **AUD-09 (HIGH — Store Compliance):** Native `mailto:` bypass removed in Stage 1C; integrate Google Play Billing / StoreKit 2 for native Pro purchases. _(Stage 6)_
- [ ] **AUD-10 (HIGH — Native Security/Insets):** Hardcoded keystore password removed & Android `MainActivity.java` cutout + IME insets fixed in `configure-native.mjs`; add cryptographic OTA bundle verification / physical device testing. _(Stage 6)_
- [x] **AUD-18 (HIGH — Session Race/UUID):** Moved `create_session_room` ahead of session navigation in `AppRouter.tsx`, removed mount-time duplicate call in `ActiveSession.tsx`, and eliminated `'tx-1'` UUID fallbacks. _(Stage 3)_
- [x] **AUD-19 (HIGH — Router Freeze/Leak):** Fixed `AppRouter.tsx` stale `user` closure via `userRef`, fixed `?s=` reload flow, and added awaited `CapApp.addListener` disposal guard. _(Stage 3)_
- [x] **AUD-27 (HIGH — Domain Math):** Enforced `isScApplicable` in `SessionContext` & `mathEngine`, accumulated full precision per member with 100%-claim conservation guard, clamped `parseQty`, guarded `dividers === 0`, and added Vitest regression tests. _(Stage 3)_
- [ ] **AUD-28 (HIGH — Native Exports):** Add `@capacitor/filesystem` + `@capacitor/share` native export adapter and UTF-8-safe PDF handling. _(Stage 6)_
- [x] **AUD-29 (HIGH — Ledger Loop/Wildcards):** Guarded `Ledger.tsx` auto-settle via `attemptedZeroKeysRef`, escaped `.ilike` wildcards, wrapped `settleBothDirectionsInDB`/`fetchLedger` in `useCallback`, and switched Splitwise import to atomic `import_splitwise_balances` RPC. _(Stage 3)_
- [x] **AUD-30 (HIGH — Home/Profile UX):** Included joined rooms on `Home.tsx` (host-gated Rename/Delete), added `<ConfirmSheet>` + ID-based netting for Trip Folders, persisted `ekwly_onboarded_<uid>` + UPI validation in `Profile.tsx`, and wiped `ekwly_*` storage on account deletion. _(Stage 3)_
- [ ] **AUD-31 (HIGH — WCAG AA):** Remove `user-scalable=0` in `index.astro`, remove `.premium-gradient-card::before` shine animation, and add `aria-live="polite"` to `showToast`. _(Stage 4A)_
- [x] **AUD-12 & AUD-21 (MEDIUM — UI/Hook Bugs):** Fixed `Payments` `isFocusedRef` input jitter + batched payment updates, short-circuited closed `WorkbenchRuleDrawers` previews, throttled `useSessionSync` focus refetch (10s), fixed `ActiveSession` title/portal, `ReceiptWorkbench` `itemFormRef`, `QrScannerModal` `callbacksRef`, and `DebtMatrix` ID-based breakdown lookup. _(Stage 3)_

## P2 — Performance, Tooling, Accessibility & Maintainability

- [x] **AUD-32 (MEDIUM — Tooling/Linting):** Migrated to ESLint 10 flat config (`eslint.config.mjs`), `@astrojs/check`, `typescript@^6.0.3`, added `check`/`lint`/`format:check`, cleared all errors & hints. _(Stage 0 & Stage 2)_
- [ ] **AUD-13 (MEDIUM — SQL Indexes & Analytics):** Add `claims(member_id)` & `LOWER(trim(venue_name))` indexes, drop `idx_sessions_host_id`, add `CHECK` constraints, move `Analytics` category audit into a SQL RPC. _(Stage 6)_
- [ ] **AUD-14 (MEDIUM — A11y & Motion):** Dialog focus traps + `Escape` + ARIA roles, `useId()` in `BrandLogo`, global `<MotionConfig reducedMotion="user">`, replace inline `💡` emoji in `SpotlightTour`. _(Stage 4A–4B)_
- [ ] **AUD-15 (MEDIUM — Maintainability):** Revoke blob URLs via `fileExport.ts` & decompose monolithic components _(Stage 4A–4B)_; generate `database.types.ts` to eliminate remaining `any` warnings and adopt TanStack Query _(Stage 6)_.
- [ ] **AUD-22 (MEDIUM — Network Efficiency):** `assignSinglePayer` batched in Stage 3; deduplicate quota fetches via `entitlements.ts` _(Stage 4A)_; move `Friends` dossier into a single SQL RPC _(Stage 6)_.
- [ ] **AUD-33 (MEDIUM — Typography & Hydration):** Bundle `@fontsource-variable/inter`, unify `ekwly_theme` in `delete-account.astro`, remove dead `.toggle-label` _(Stage 4A)_; single React root + static boot shell in `index.astro` _(Stage 6)_.
