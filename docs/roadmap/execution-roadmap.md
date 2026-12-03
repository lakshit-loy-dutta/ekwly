# Ekwly — Staged Engineering Execution Roadmap

> **Operating Rule:** Work incrementally stage-by-stage. Every stage must pass `pnpm test`, `pnpm check`, `pnpm lint`, and `pnpm build` (plus stage-specific security/device validations) before advancing.

---

## Stage 0 — Repo Housekeeping & Tooling Baseline (COMPLETE)

- [x] Removed obsolete artifacts, untracked `supabase/.temp/` & `brand-kit/`, hardened `.gitignore`.
- [x] Pinned `typescript@^6.0.3`, configured ESLint 10 (`eslint.config.mjs`) + `@astrojs/check`, cleared all lint errors and TypeScript hints.
- [x] **Stage 0.5:** Reorganized `docs/` into `architecture/`, `design/`, `release/`, and `roadmap/` and added `docs/` to `scripts/export-audit-pack.mjs`.

## Stage 1 — P0 Security, Billing, OCR & Build/OTA Fixes (COMPLETE)

- [x] **Stage 1A:** Billing/quota trigger lockdown, atomic `consume_ai_scan_quota` / `refund_ai_scan_quota` RPCs, `payment_events` table, `prune_stale_data` locked to `service_role`, least-privilege grants, `search_venue_items` hardening, and all 6 session tables added to `supabase_realtime`.
- [x] **Stage 1B:** Upgraded `scan-receipt` (high-res vision, CGST/SGST merge, venue DB priors, Pass 2 math self-correction), upgraded `MagicScanner.tsx` (`Camera.takePhoto`/`chooseFromGallery`, short-edge compression, additive `addTaxPresetsBatchToDB`), and dynamic `scripts/configure-native.mjs` (`doctor`, IME insets, no hardcoded keystore password, deep-link manifests).
- [x] **Stage 1C:** Added server-signed `create-razorpay-order` Edge Function, hardened `razorpay-webhook` (constant-time HMAC + idempotency), and updated `src/lib/razorpay.ts`.
- [x] **Stage 1D:** Separated Capacitor `/` OTA bundle build in `deploy.yml` with CI quality gates, gated `AstroPWA` off Capacitor builds in `astro.config.mjs`, split `PwaUpdater.tsx`, and removed duplicate manifest tag in `index.astro`.

## Stage 2 — Participant-Scoped RLS & Account-Deletion Integrity (COMPLETE)

- [x] Deployed `20261125000001_stage2_participant_rls.sql`: `session_participants`, `session_secrets`, `create_session_room`, `join_session_with_pin`, `get_host_session_pin`, `search_public_profiles`, `get_related_profiles`, immutable `ledger`/`members` triggers, and `sessions.host_id ON DELETE SET NULL`.
- [x] Updated `AppRouter.tsx`, `Friends.tsx`, `Ledger.tsx`, `DebtMatrix.tsx`, `ReceiptWorkbench.tsx`, `Home.tsx`, and `useSessionMutations.ts` to use safe RPCs and host-gated member controls.

## Stage 3 — Core Reliability, Math Engine, Routing & Offline Queue (COMPLETE)

- [x] Fixed `mathEngine.ts`, `SessionContext.tsx`, and `utils.ts` (`AUD-27`) and expanded Vitest coverage.
- [x] Fixed `AppRouter.tsx` stale `user` closure, Capacitor listener cleanup, and `?s=` reload flow (`AUD-19`).
- [x] Eliminated `ActiveSession` creation race & `'tx-1'` UUID fallback (`AUD-18`), hardened `offlineQueue.ts`, added mutation rollbacks, and deployed Stage 3B atomic RPCs (`replace_session_ledger`, `unlock_session_room`, `replace_session_tax_presets`, `import_splitwise_balances`) (`AUD-07`).
- [x] Fixed `LegalLayout.astro` / `privacy.astro` (`AUD-08`), `Ledger.tsx` auto-settle loop & wildcards (`AUD-29`), `Home.tsx` joined sessions & trip confirm (`AUD-30`), `Profile.tsx` onboarding & storage wipe (`AUD-30`), and UI/hook bugs (`AUD-12`, `AUD-21`).

## Stage 4 — DRY Core, De-AI UI/UX Overhaul & Monolith Decomposition (COMPLETE)

- [x] **Stage 4A (DRY Core & Visual System Reset):** Extracted `brandPaths.ts`, `brandCanvas.ts`, `fileExport.ts` (with blob URL revocation), `entitlements.ts`, `mathEngine.minimizeBalances`, `GlobalSummary.totalTax`/`grossTotal`, `utils.parseEkwlyQr`, and `utils.normalizeScRate`. Bundled `@fontsource-variable/inter`, stripped `.bg-grid-pattern` & `.premium-gradient-card::before` shine, removed `user-scalable=0`, wired `<MotionConfig reducedMotion="user">`, and completed WCAG AA dialog/toast/SVG accessibility (`AUD-14`, `AUD-31`, `AUD-33`).
- [x] **Stage 4B (Receipt-First Workbench, De-AI Redesign & Monolith Breakup):** Rebuilt `ReceiptWorkbench.tsx` (`SessionContextBar`, `AddItemSheet`, `ThermalReceiptCard`, `ReceiptItemRow`, `TableRosterSheet`), split `WorkbenchRuleDrawers.tsx` (`rules/*`), `DebtMatrix.tsx` (`settlement/*`), `Home.tsx` (`home/*`), and `Friends.tsx` (`friends/*`), added deterministic meet-in-the-middle tax subset solver (`scan-receipt`), and fixed fractional SC % display.

## Stage 5 — First-Class Shared Trips, Midnight-Safe Outings & Revamped Exports (COMPLETE)

- [x] **Stage 5A (Backend, Round-Off & Smart QRs):** Deployed `20261201000001_stage5a_trips_and_roundoff.sql` (`trips`, `trip_secrets`, `trip_participants`, `trip_members`, `sessions.trip_id` / `session_kind` / `expense_category` / `expense_at` / `round_off_override`, 6 atomic Trip RPCs, revoked residual `venues` write grants, dropped redundant `idx_sessions_host_id`). Shipped `RoundOffSheet` + OCR round-off preservation, and smart per-debtor pre-filled (1–4) vs. open-amount (5+) UPI QRs in Bento Cards & PDFs.
- [x] **Stage 5B (Trip Workspace, Dedicated Ledger & Exports):** Built `tripMath.ts` + unit tests (23 passing tests), `useTrip.ts`, `TripWorkspace.tsx` (Stops/Timeline + Dedicated Trip Ledger), multi-payer `QuickExpenseSheet.tsx`, `TripCrewSheet.tsx`, `?t=` invite QR routing in `AppRouter.tsx` & `Lobby.tsx`, cloud Trips + legacy folder upgrade in `Home.tsx`, and revamped `exportTripBentoCard` & `exportTripToPDF` (`tripExports.ts`).

## Stage 6 — Native Mobile Runtime, Performance RPCs & Hardware QA Fixes (COMPLETE)

- [x] **Stage 6A (Native Runtime & Zero-Warning Codebase):** Wired PKCE native OAuth/OTP deep-link callbacks (`com.ekwly.app://auth-callback` + `@capacitor/browser` + `supabase/config.toml`) (`AUD-25`), added `@capacitor/filesystem` + `@capacitor/share` native export adapter (`AUD-28`), and cleared all 24 remaining ESLint `no-explicit-any` warnings (`AUD-15`).
- [x] **Stage 6B (DB Performance, RPCs & Fair-Use Guard):** Deployed `20261201000002_stage6b_perf_rpcs_and_fairuse.sql` (`idx_claims_member_id`, `idx_sessions_venue_name_norm`, `CHECK` constraints, 300/mo Pro fair-use scan ceiling, `get_personal_category_audit` RPC, `get_friend_dossier` RPC) (`AUD-13`, `AUD-22`), and unified `PwaUpdater` into a single React root (`AUD-33`).
- [x] **Stage 6C (Hardware QA Bugfixes):** Fixed Android double-IME keyboard padding in `MainActivity.java` & `BottomSheet.tsx`, added `UserAvatar.tsx` (`referrerPolicy="no-referrer"`) fixing native Google avatars, routed legal pages to `@capacitor/browser` on native, and added instant export loading spinners on all PDF/Bento buttons.

## Stage 7 — Failsafe Magic Scan, Update Pipeline, 120Hz Glassmorphism & UX Polish (COMPLETE)

- [x] **Stage 7A (Failsafe ₹0 Multi-Provider OCR + 2-Tier Update Pipeline):** Upgraded `scan-receipt` with live NDJSON progress streaming, fault attribution + copyable diagnostic trace, and Gemini (`thinkingLevel: 'LOW'`) → OpenRouter (`openrouter/free` at ₹0) cross-provider fallback; upgraded `MagicScanner.tsx` with live step progress & 1-tap retry; fixed 2-tier `PwaUpdater.tsx` + `deploy.yml` (`minNativeBuild`, `apkUrl`, `'dev'` build protection); fixed `export-audit-pack.mjs` globs (`AUD-10`, `AUD-24`).
- [x] **Stage 7B (120Hz Native Engine & 4-Tier Glassmorphism Foundation):** Patched `MainActivity.java` `preferredDisplayModeId` for locked 120Hz WebView rendering, added fixed `.ambient-mesh` + `.glass-panel` / `.glass-hero` / pseudo-glass `.surface-card` tiers, stripped full-screen scrim blur, and converted `width`/`transition-all` animations to GPU `scaleX`/`transform`.
- [x] **Stage 7C (Dashboard, Login & Trip/Night Out UX Overhaul):** Hardened default RPC grants (`20261202000001_revoke_default_rpc_grants.sql`), redesigned `Home.tsx` (`Bills | Night Outs | Trips` spring switcher, `.glass-hero` Balance Card, 2 glass quick tiles, `JoinRoomSheet`, pinned `In progress` drafts, venue-first titles), upgraded `BottomDock` `+` into 3-way Create Sheet, rewrote `CreateTripSheet` (`Trip` vs. `Night out`), redesigned `Auth.tsx` (floating mini-receipt + frosted auth card), and fixed non-host receipt affordances + solo-scan prompt.
- [x] **Stage 7D (Brand Loader & Micro-Interaction Choreography):** Activated all 4 `BrandLoader` modes (`lockin`, `equalizer`, `scan`, and `SuccessPulse` `success` overlay), added directional view transitions (`AppRouter`), spring `ToggleSwitch`, `layoutId` pills on `DiscountsSheet` & `QuickExpenseSheet`, tactile chips on `ReceiptItemRow`, `.glass-panel`/`.glass-hero` on KPI & hero cards, and unified typography.

## Stage 8 — Distribution, Billing Readiness & Post-v1.0 Enhancements (NEXT)

- [ ] **Direct Android Distribution & Store Readiness (₹0 Until Revenue):**
  - Automate signed `Ekwly.apk` publishing to GitHub Releases on version tags (`build-native.yml`) so Tier 2 native binary updates resolve cleanly at ₹0 cost.
  - Add a build-time distribution flag (`VITE_NATIVE_STORE_BUILD`) to allow direct-APK Razorpay UPI checkout while keeping Google Play Billing / StoreKit 2 gated for store submissions (`AUD-09`).
  - Complete final physical Android & iOS hardware QA (`AUD-10`), and switch Gemini / OpenRouter keys to Pay-As-You-Go tiers once Pro revenue begins flowing.
- [ ] **Cross-Device & Desktop Enhancements:**
  - Migrate `SavedSquads` from `localStorage` to Supabase (`profile` or `squads` table) for seamless PWA/Android/iOS sync.
  - Add Desktop & Tablet 2-Column Split-Screen Workbench (`max-w-6xl lg:grid-cols-12`), and optionally adopt generated `database.types.ts` + TanStack Query.
