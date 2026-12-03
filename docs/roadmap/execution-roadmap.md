# Ekwly — Staged Engineering Execution Roadmap

> **Operating Rule:** Work incrementally stage-by-stage. Every stage must pass `pnpm test`, `pnpm check`, `pnpm lint`, and `pnpm build` (plus stage-specific security/device validations) before advancing.

---

## Stage 0 — Repo Housekeeping & Tooling Baseline (COMPLETE)

- [x] Removed obsolete artifacts, untracked `supabase/.temp/` & `brand-kit/`, hardened `.gitignore`.
- [x] Pinned `typescript@^6.0.3`, configured ESLint 10 (`eslint.config.mjs`) + `@astrojs/check`, cleared all lint errors and TypeScript hints.
- [x] **Stage 0.5:** Reorganized `docs/` into `architecture/`, `design/`, `release/`, and `roadmap/`.

## Stage 1 — P0 Security, Billing, OCR & Build/OTA Fixes (COMPLETE)

- [x] **Stage 1A:** Billing/quota trigger lockdown, atomic `consume_ai_scan_quota` / `refund_ai_scan_quota` RPCs, `payment_events` table, `prune_stale_data` locked to `service_role`, least-privilege grants, `search_venue_items` hardening, and all 6 session tables added to `supabase_realtime`.
- [x] **Stage 1B:** Upgraded `scan-receipt` (high-res vision, CGST/SGST merge, venue DB priors, Pass 2 math self-correction), upgraded `MagicScanner.tsx` (short-edge compression, additive `addTaxPresetsBatchToDB`), and dynamic `scripts/configure-native.mjs`.
- [x] **Stage 1C:** Added server-signed `create-razorpay-order` Edge Function, hardened `razorpay-webhook` (constant-time HMAC + idempotency), and updated `src/lib/razorpay.ts`.
- [x] **Stage 1D:** Separated Capacitor `/` OTA bundle build in `deploy.yml` with CI quality gates, gated `AstroPWA` off Capacitor builds in `astro.config.mjs`, split `PwaUpdater.tsx`, and removed duplicate manifest tag in `index.astro`.

## Stage 2 — Participant-Scoped RLS & Account-Deletion Integrity (COMPLETE)

- [x] Deployed `20261125000001_stage2_participant_rls.sql`: `session_participants`, `session_secrets`, `create_session_room`, `join_session_with_pin`, `get_host_session_pin`, `get_related_profiles`, immutable `ledger`/`members` triggers, and `sessions.host_id ON DELETE SET NULL`.
- [x] Updated core views and hooks to use safe RPCs and host-gated member controls.

## Stage 3 — Core Reliability, Math Engine, Routing & Offline Queue (COMPLETE)

- [x] Fixed `mathEngine.ts`, `SessionContext.tsx`, and `utils.ts` (`AUD-27`) and expanded Vitest coverage.
- [x] Fixed `AppRouter.tsx` stale `user` closure, Capacitor listener cleanup, and `?s=` reload flow (`AUD-19`).
- [x] Eliminated `ActiveSession` creation race & `'tx-1'` UUID fallback (`AUD-18`), hardened `offlineQueue.ts`, added mutation rollbacks, and deployed atomic Stage 3B RPCs (`AUD-07`).
- [x] Fixed `LegalLayout.astro` / `privacy.astro` (`AUD-08`), `Ledger.tsx` auto-settle loop & wildcards (`AUD-29`), `Home.tsx`, `Profile.tsx` (`AUD-30`), and UI/hook bugs (`AUD-12`, `AUD-21`).

## Stage 4 — DRY Core, De-AI UI/UX Overhaul & Monolith Decomposition (COMPLETE)

- [x] **Stage 4A:** Extracted `brandPaths.ts`, `brandCanvas.ts`, `fileExport.ts`, `entitlements.ts`, `mathEngine.minimizeBalances`, `GlobalSummary.totalTax`/`grossTotal`, `utils.parseEkwlyQr`, `utils.normalizeScRate`. Bundled `@fontsource-variable/inter`, stripped `.bg-grid-pattern` & shine sweep, wired `<MotionConfig reducedMotion="user">`, and completed WCAG AA dialog/toast/SVG accessibility.
- [x] **Stage 4B:** Rebuilt `ReceiptWorkbench.tsx` into modular receipt-first components, decomposed `WorkbenchRuleDrawers`, `DebtMatrix`, `Home`, and `Friends`, and added deterministic meet-in-the-middle tax subset solver in `scan-receipt`.

## Stage 5 — First-Class Shared Groups, Midnight-Safe Hangouts & Exports (COMPLETE)

- [x] **Stage 5A:** Deployed `20261201000001_stage5a_trips_and_roundoff.sql`, shipped `RoundOffSheet`, OCR round-off preservation, and smart per-debtor vs. open-amount UPI QRs.
- [x] **Stage 5B:** Built `tripMath.ts` + tests, `useTrip.ts`, `TripWorkspace.tsx`, multi-payer `QuickExpenseSheet.tsx`, `TripCrewSheet.tsx`, `?t=` invite routing, and `tripExports.ts`.

## Stage 6 — Native Mobile Runtime, Performance RPCs & Hardware QA Fixes (COMPLETE)

- [x] **Stage 6A:** Wired PKCE native OAuth/OTP deep links (`com.ekwly.app://auth-callback`), native export adapter (`fileExport.ts`), and cleared all 24 ESLint `no-explicit-any` warnings.
- [x] **Stage 6B:** Deployed `20261201000002_stage6b_perf_rpcs_and_fairuse.sql` (indexes, `CHECK` constraints, 300/mo Pro fair-use ceiling, dossier RPC) and unified `PwaUpdater` into `<AppRouter/>`.
- [x] **Stage 6C:** Fixed Android double-IME keyboard padding, added `UserAvatar.tsx`, routed native legal links to `@capacitor/browser`, and added export loading spinners.

## Stage 7A–7E — Failsafe OCR, 120Hz Glassmorphism, Social Circle & Insights (COMPLETE)

- [x] **Stage 7A:** Streaming NDJSON `scan-receipt` with fault attribution + Gemini -> OpenRouter free fallback; 2-tier `PwaUpdater.tsx` + `deploy.yml` manifest.
- [x] **Stage 7B:** Android `preferredDisplayModeId` 120Hz lock, `.ambient-mesh`, 4-tier glassmorphism tokens, zero scrim blur, GPU-composited animations.
- [x] **Stage 7C–7D:** Default RPC grant lockdown, frosted Balance Hero, `Auth.tsx` mini-receipt hero, 4-mode `BrandLoader` + `SuccessPulse`, spring `ToggleSwitch`, directional view transitions.
- [x] **Stage 7E:** Deployed `20261203000001_stage7e_social_and_insights.sql` — user-chosen `@username` handles, two-way friend requests, privacy-locked lookup, optional non-friend table request prompt, elevated protruding `+` dock button with live request badge, Option B Dashboard + Circle Activity preview + header Join button, `Hangouts` & `Vacations` all-day terminology, greyed-out Phone card, and Free + Pro Insights suite.

## Stage 7F–7H — Pre-Launch Hardening, DRY Modularity & 120Hz Polish (COMPLETE)

- [x] **Stage 7F:** Deployed `20261203000002_stage7f_security_realtime_and_squads.sql` (`invite_token`, trip grant revokes, PIN brute-force rate limiting, atomic `toggle_item_claim`, optimized CTE `get_personal_insights`, single-RPC `get_social_graph`, RLS `saved_squads`), hardened all 3 Edge Functions, and generated `src/lib/database.types.ts`.
- [x] **Stage 7G:** Centralized `storage.ts`, `cacheKeys.ts`, `validators.ts`, `groupMeta.ts`, `insightsExport.ts`, `ledgerActions.ts`, `squads.ts`, `qrCanvas.ts`, RPC-capable `offlineQueue.ts`, dead CSS/config cleanup, and 35 passing Vitest tests.
- [x] **Stage 7H:** Atomic multiplayer claims, auto-escalating Realtime, decomposed `AppRouter.tsx` + `src/components/router/*` + `<ErrorBoundary>`, shared `MemberHandlePicker`, cloud-synced `SavedSquads`, `<=3` live blur layers on Home, memoized `ReceiptItemRow`, lazy QR exports, stale-request guards, and SHA-256 OTA verification.

## Stage 8 — Copy/Legal Sync, Desktop Split-Screen & Release Automation (COMPLETE — READY FOR `v1.0.0`)

- [x] **Stage 8A — Legal, Copy Sync, Viral Loop & Contextual Vacation Pass (`AUD-39`):**
  - Disclosed OpenRouter zero-retention ephemeral OCR in `privacy.astro`; migrated `delete-account.astro` to `LegalLayout.astro`; synced `terms.astro`, `refunds.astro`, `README.md`, `SpotlightTour.tsx`, `ProUpgradeSheet.tsx`, `JoinRoomSheet.tsx`, `TripsSection.tsx`, `Auth.tsx`, `MagicScanner.tsx`, `TripTimelineTab.tsx`, and `TripWorkspace.tsx`.
  - Added Ekwly install URL to Bento Receipt & WhatsApp nudge exports (`bentoReceipt.ts`) and contextual ₹49 7-Day Vacation Pass prompt inside Vacations when `0/3` scans remain.
- [x] **Stage 8B — Desktop Split-Screen, `useTrip` Parity, Store Flag & Signed APK Releases (`AUD-09`, `AUD-10`):**
  - Added responsive 2-column desktop/tablet split-screen workbench (`max-w-5xl lg:grid-cols-12`) for `ReceiptWorkbench` & `TripWorkspace`.
  - Upgraded `useTrip.ts` to full Realtime parity with `useSessionSync.ts` (auto-escalation on linked crew adds, `trips` `DELETE` exit listener, channel recovery, stale-request guard, CSPRNG IDs, `invalidateCache.afterFinancialChange()`).
  - Wired `VITE_NATIVE_STORE_BUILD` build-time distribution flag (`astro.config.mjs`, `src/env.d.ts`, `src/lib/razorpay.ts`, `package.json` `build:aab`, `build-native.yml`).
  - Automated signed `Ekwly.apk` publishing to GitHub Releases on `v*` tags in `.github/workflows/build-native.yml`.

## Launch Operational Checklist (Final Go-Live)

- [ ] Run 6-point physical Android (120Hz) & iOS smoke test on signed `Ekwly.apk` (`AUD-10`).
- [ ] Add `ANDROID_KEYSTORE_BASE64`, `EKWLY_KEYSTORE_PASS`, and `EKWLY_KEY_ALIAS` to GitHub Repository Secrets.
- [ ] Push `main` (deploys Web PWA + SHA-256 `ota-bundle.zip`) and push `v1.0.0` tag (publishes signed `Ekwly.apk` Release).
- [ ] Switch Gemini / OpenRouter keys to Pay-As-You-Go once Pro revenue begins.
