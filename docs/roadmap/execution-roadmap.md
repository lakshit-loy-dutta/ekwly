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

## Stage 7F — Security, SQL Optimization, Cloud Squads & Edge Functions (COMPLETE)

- [x] Deployed `20261203000002_stage7f_security_realtime_and_squads.sql`: rotatable `profiles.invite_token` + token-verified `connect_via_invite_qr(p_friend_id, p_token)`; revoked trip-table `GRANT ALL`; dropped legacy `sessions.pin`, `get_personal_category_audit()`, and `search_public_profiles()`; enabled `REPLICA IDENTITY FULL` on `sessions` & `connections`; added `pin_attempt_logs` brute-force rate limiting; added atomic `toggle_item_claim()` RPC (`FOR UPDATE`); optimized `get_personal_insights()` (Model B S.C. tax, case-insensitive venues, hash-joined CTEs); consolidated `get_social_graph()`; created RLS-protected `public.saved_squads`.
- [x] Hardened and typed `create-razorpay-order`, `razorpay-webhook` (`order.notes` precedence + Razorpay API order fallback), and `scan-receipt` (45s wall-clock cap, `req.signal` abort propagation, CORS allowlist).
- [x] Generated `src/lib/database.types.ts` directly from live schema.

## Stage 7G — Core Modularity, DRY Lib Architecture & Unit Tests (COMPLETE)

- [x] Centralized `storage.ts` (typed keys + CSPRNG ID/PIN generators), `cacheKeys.ts` (fixing `insights_v2_` invalidation), `validators.ts`, `groupMeta.ts`, `insightsExport.ts`, `ledgerActions.ts`, `squads.ts`, and lazy `qrCanvas.ts`.
- [x] Upgraded `offlineQueue.ts` to support `RPC` tasks (`enqueueRpc`), deleted dead `.toggle-switch` CSS & legacy `.eslint.cjs` config reference, and expanded Vitest coverage to 35 passing tests across 7 suites.

## Stage 7H — Multiplayer Sync, Router Decomposition & 120Hz UI Polish (COMPLETE)

- [x] Upgraded `useSessionSync.ts`, `useSessionMutations.ts`, `ReceiptItemRow.tsx`, `ThermalReceiptCard.tsx`, and `ActiveSession.tsx` (atomic `toggleItemClaimInDB`, auto-escalating Realtime, `sessions` `DELETE` & channel recovery, `React.memo` rows, `hostId === currentUserId`).
- [x] Decomposed `AppRouter.tsx` into `src/components/router/*` + root `<ErrorBoundary>`, wired live incoming friend-request Realtime badge, cross-device onboarding (`!profile.username`), offline room creation `enqueueRpc`, token-protected Friend QR invites, and removed dead `Lobby.tsx`.
- [x] Extracted shared `MemberHandlePicker` for `TableRosterSheet` and `TripCrewSheet`; migrated `SavedSquads` to cloud `public.saved_squads`; capped `Home.tsx` at <=3 live blur layers; switched `CollectionTray`, `Ledger`, and `TripLedgerTab` to lazy QR generation; added stale-request cancellation guards, unified `pb-32` clearance, and wired SHA-256 checksum verification in `PwaUpdater.tsx`.

---

## Stage 8 — Copy/Legal Sync, Desktop Split-Screen & Release Automation (IN PROGRESS — GO-LIVE)

- [ ] **Stage 8A — Legal, Copy Sync, Viral Loop & Contextual Vacation Pass (`AUD-39`):**
  - Disclose OpenRouter zero-retention ephemeral OCR in `privacy.astro`; migrate `delete-account.astro` to `LegalLayout.astro`; sync `terms.astro`, `refunds.astro`, `README.md`, `SpotlightTour.tsx`, `ProUpgradeSheet.tsx`, `JoinRoomSheet.tsx`, `TripsSection.tsx`, `Auth.tsx`, `MagicScanner.tsx`, `TripTimelineTab.tsx`, and `TripWorkspace.tsx`.
  - Add Ekwly install URL to Bento Receipt & WhatsApp nudge exports (`bentoReceipt.ts`) and contextual ₹49 7-Day Vacation Pass prompt inside Vacations when `0/3` free scans remain.
- [ ] **Stage 8B — Desktop Split-Screen, `useTrip` Parity, Store Flag & Signed APK Releases (`AUD-09`, `AUD-10`):**
  - Responsive 2-column desktop/tablet split-screen workbench (`max-w-6xl lg:grid-cols-12`) for Receipt & Group Workspaces.
  - Verify/align `useTrip.ts` Realtime auto-escalation & `trips` `DELETE` handling with `useSessionSync.ts`.
  - Automate signed `Ekwly.apk` publishing to GitHub Releases on `v*` tags in `.github/workflows/build-native.yml`.
  - Add `VITE_NATIVE_STORE_BUILD` build-time distribution flag (`src/env.d.ts`, `src/lib/razorpay.ts`) so direct-APK installs allow Razorpay UPI checkout while Play Store / App Store builds gate native purchases until Play Billing / StoreKit 2 is enabled.
  - Complete final physical Android & iOS hardware QA and switch AI keys to Pay-As-You-Go once Pro revenue begins.
