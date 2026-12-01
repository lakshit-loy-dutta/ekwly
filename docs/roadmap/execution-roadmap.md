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

- [x] **Stage 4A (DRY Core & Visual System Reset):** Extracted `brandPaths.ts`, `brandCanvas.ts`, `fileExport.ts` (with blob URL revocation), `entitlements.ts`, `mathEngine.minimizeBalances`, `GlobalSummary.totalTax`/`grossTotal`, `utils.parseEkwlyQr`, and `utils.normalizeScRate` (19 passing Vitest tests). Bundled `@fontsource-variable/inter`, stripped `.bg-grid-pattern` & `.premium-gradient-card::before` shine, removed `user-scalable=0`, wired `<MotionConfig reducedMotion="user">`, and completed WCAG AA dialog/toast/SVG accessibility (`AUD-14`, `AUD-31`, `AUD-33`).
- [x] **Stage 4B (Receipt-First Workbench, De-AI Redesign & Monolith Breakup):** Rebuilt `ReceiptWorkbench.tsx` into the Receipt-First layout (`SessionContextBar`, `AddItemSheet`, `ThermalReceiptCard`, `ReceiptItemRow`, `TableRosterSheet`), split `WorkbenchRuleDrawers.tsx` (`rules/*`), `DebtMatrix.tsx` (`settlement/*`), `Home.tsx` (`home/*`), and `Friends.tsx` (`friends/*`), replaced centered-circle tab headers with compact left-aligned editorial headers, reserved `Sparkles` for AI Magic Scan, and added 3-model automatic fallback cascade (`gemini-4-hydrogen` → `gemini-3.8-flash` → `gemini-3.5-flash-lite`) in `scan-receipt`.

## Stage 5 — First-Class Shared Trips, Midnight-Safe Outings & Revamped Exports (NEXT)

- [ ] **Pre-Stage 5 Micro-Cleanup:** Fix `scripts/export-audit-pack.mjs` glob to include `src/components/{home,friends,trips}/**`, call `invalidateUserEntitlement` after Razorpay success in `razorpay.ts`, remove residual `👋` in `utils.ts`, and fix minor typo in `terms.astro`.
- [ ] **Stage 5A (Trips & Outings Backend):** Deploy SQL migration adding `trips` (`grouping_mode`: `by_day` for Multi-Day Trips vs. `continuous` for midnight-safe Outings/Crawls), `trip_secrets`, `trip_participants`, `trip_members`, `sessions.trip_id` / `session_kind` / `expense_category`, trip-scoped RLS + Realtime, 6 atomic RPCs (`create_trip_workspace`, `join_trip_with_pin`, `get_trip_host_pin`, multi-payer `add_trip_quick_expense`, `link_session_to_trip`, `settle_trip_ledger`), and revoke excess write grants on `public.venues`.
- [ ] **Stage 5B (Trip Workspace, Dedicated Trip Ledger & Revamped Exports):** Build `TripWorkspace.tsx` (Stops/Timeline tab + Dedicated Trip Ledger tab), `QuickExpenseSheet.tsx` (single & multi-payer), `?t=` invite QR routing, legacy localStorage Trip Folder upgrade path, and revamped Trip + Single-Bill PDFs (`pdf.ts`) & Bento Receipt Cards (`bentoReceipt.ts`).

## Stage 6 — Native Mobile (Android / iOS) Compliance, Performance & Target Architecture

- [ ] Wire native OAuth/OTP deep-link callbacks (`com.ekwly.app://auth-callback` + `@capacitor/browser` + Supabase `additional_redirect_urls`) (`AUD-25`).
- [ ] Add `@capacitor/filesystem` + `@capacitor/share` native export adapter inside `fileExport.ts` (`AUD-28`).
- [ ] Verify physical Android 14–16 keyboard/back behavior & iOS WKWebView safe areas (`AUD-10`).
- [ ] Integrate Play Billing / StoreKit 2 when company/merchant accounts are ready (`AUD-09`), add Pro fair-use scan ceiling in `consume_ai_scan_quota`, and move Gemini API key to Pay-As-You-Go billing before public Play Store release.
- [ ] Add SQL indexes (`claims(member_id)`, `LOWER(trim(venue_name))`, drop redundant `idx_sessions_host_id`), `CHECK` constraints, and server-side RPCs for `Analytics` and `Friends` dossier (`AUD-13`, `AUD-22`).
- [ ] Generate `database.types.ts` via `supabase gen types typescript`, eliminate remaining `any` warnings, unify single React root boot shell in `index.astro`, and adopt TanStack Query (`AUD-15`, `AUD-33`).
- [ ] **Post-v1.0 Enhancements:** Desktop & Tablet 2-Column Split-Screen Workbench (`max-w-6xl lg:grid-cols-12`) and cloud-synced Saved Squads.
