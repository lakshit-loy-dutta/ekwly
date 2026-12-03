# Ekwly — Database Schema, Views, Triggers & RLS Model

> **Source of Truth:** Verified directly against live production dump (`4-supabase-audit_4.sql`, December 3, 2026 — Post-Stage 7F).

---

## 1. Tables & Constraints (`public` Schema — 18 RLS Tables)

| Table                      | Primary Key                         | Key Foreign Keys & Cascades                                                       | Constraints & Replica Identity                                                                                                                         |
| :------------------------- | :---------------------------------- | :-------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`profiles`**             | `id` (`uuid`)                       | `id -> auth.users(id) ON DELETE CASCADE`                                          | Unique case-insensitive `username` (`^[a-z0-9_.]{3,24}$`); billing/quota locked to `service_role`; rotatable `invite_token` (`NOT NULL`)               |
| **`connections`**          | `(user_id, friend_id)`              | `user_id`/`friend_id -> auth.users(id) CASCADE`                                   | `status CHECK IN ('pending', 'accepted')`, `user_id <> friend_id`, unique unordered pair index; `REPLICA IDENTITY FULL`                                |
| **`saved_squads`**         | `id` (`uuid`)                       | `user_id -> auth.users(id) ON DELETE CASCADE`                                     | Cloud-synced squad definitions (`name`, `members jsonb`); owner-only RLS (`auth.uid() = user_id`)                                                      |
| **`pin_attempt_logs`**     | `(user_id, target_kind, target_id)` | `user_id -> auth.users(id) ON DELETE CASCADE`                                     | Tracks failed PIN guesses (`service_role` only; 5 fails -> 15 min lockout; pruned daily by `prune_stale_data`)                                         |
| **`trips`**                | `id` (`text`)                       | `host_id -> auth.users(id) ON DELETE SET NULL`                                    | `grouping_mode CHECK IN ('by_day', 'continuous')` (Vacation / Hangout); `status CHECK IN ('active', 'settled', 'archived')`; `REPLICA IDENTITY FULL`   |
| **`trip_secrets`**         | `trip_id` (`text`)                  | `trip_id -> trips(id) ON DELETE CASCADE`                                          | Stores group join `pin`; readable/writable strictly by host or `SECURITY DEFINER` RPCs                                                                 |
| **`trip_participants`**    | `(trip_id, user_id)`                | `trip_id -> trips(id) CASCADE`; `user_id -> auth.users(id) CASCADE`               | `role CHECK IN ('host', 'member')`; indexed on `user_id`; governs group & child-session RLS; `REPLICA IDENTITY FULL`                                   |
| **`trip_members`**         | `id` (`uuid`)                       | `trip_id -> trips(id) CASCADE`; `user_id -> profiles(id) SET NULL`                | Persistent crew roster pre-populated into child bills/expenses; `REPLICA IDENTITY FULL`                                                                |
| **`sessions`**             | `id` (`text`)                       | `host_id -> auth.users(id) ON DELETE SET NULL`; `trip_id -> trips(id) SET NULL`   | `status`, `session_kind`, `service_charge_rate [0..100]`, `round_off_override`, `expense_category`, `expense_at`; legacy `pin` dropped; `REPLICA FULL` |
| **`session_participants`** | `(session_id, user_id)`             | `session_id -> sessions(id) CASCADE`; `user_id -> auth.users(id) CASCADE`         | `role CHECK IN ('host', 'member')`; indexed on `user_id`; governs room-scoped RLS                                                                      |
| **`session_secrets`**      | `session_id` (`text`)               | `session_id -> sessions(id) ON DELETE CASCADE`                                    | Stores room `pin`; readable/writable strictly by room host or `SECURITY DEFINER` RPCs                                                                  |
| **`tax_presets`**          | `id` (`uuid`)                       | `session_id -> sessions(id) ON DELETE CASCADE`                                    | `CHECK (rate >= 0 AND rate <= 100)`; `REPLICA IDENTITY FULL`                                                                                           |
| **`items`**                | `id` (`uuid`)                       | `session_id -> sessions(id) CASCADE`; `tax_preset_id -> tax_presets(id) SET NULL` | `CHECK (qty > 0)`, `CHECK (price >= 0)`; `REPLICA IDENTITY FULL`                                                                                       |
| **`members`**              | `id` (`uuid`)                       | `session_id -> sessions(id) CASCADE`; `user_id -> profiles(id) SET NULL`          | `CHECK (paid_amount >= 0)`; protected by `trigger_protect_member_payment`; `REPLICA IDENTITY FULL`                                                     |
| **`claims`**               | `(item_id, member_id)`              | `item_id`, `member_id`, `session_id` `ON DELETE CASCADE`                          | Indexed on `session_id` & `member_id`; `REPLICA IDENTITY FULL`                                                                                         |
| **`ledger`**               | `id` (`uuid`)                       | `session_id CASCADE`; `creditor_id`/`debtor_id SET NULL`                          | `CHECK (amount >= 0)`; amounts/counterparties locked by `trigger_protect_ledger_immutable`; `REPLICA IDENTITY FULL`                                    |
| **`venues`**               | `id` (`uuid`)                       | None                                                                              | Unique `normalized_name`; write grants revoked from `anon`/`authenticated` (written only via trigger)                                                  |
| **`payment_events`**       | `id` (`uuid`)                       | `user_id -> profiles(id) ON DELETE SET NULL`                                      | `UNIQUE(provider_payment_id)`, `CHECK (amount_paise > 0)`; `service_role` only                                                                         |

---

## 2. Views (`security_invoker = true`, `anon` Revoked)

- **`public.global_ledger`:** Aggregates unsettled (`settled = false`) `public.ledger` rows using `public.get_profile_display_name(uuid)` + fallback names while preserving `security_invoker = true`.
- **`public.personal_analytics`:** Unions settled debtor ledger spend with locked-session net payer spend per `(user_id, venue_name)`.

---

## 3. Functions, RPCs & Triggers (`SET search_path TO 'public'`)

- **Session Lifecycle & Multiplayer RPCs (`authenticated` + `service_role`):**
  - `create_session_room(p_id, p_pin, p_name, p_trip_id)` — atomic session, secret, host participant, crew/host member population, and default tax presets creation.
  - `join_session_with_pin(p_session_id, p_pin)` (advisory-locked rate limiting) & `get_host_session_pin(p_session_id)`.
  - `toggle_item_claim(p_session_id, p_item_id, p_member_id)` — row-locked (`FOR UPDATE`) atomic dish claim toggle preventing multiplayer Last-Write-Wins overwrites.
  - `replace_session_ledger`, `unlock_session_room`, `replace_session_tax_presets`, `import_splitwise_balances`.
  - `is_session_host(p_session_id)` & `is_session_participant(p_session_id)` (includes parent Group participants).
- **Shared Hangout & Vacation RPCs (`authenticated` + `service_role`):**
  - `create_trip_workspace`, `join_trip_with_pin` (advisory-locked rate limiting), `get_trip_host_pin`, `add_trip_quick_expense`, `link_session_to_trip`, `settle_trip_ledger`, `is_trip_host`, `is_trip_participant`.
- **Social Circle, Insights & Discovery RPCs (`authenticated` + `service_role`):**
  - `check_username_available(p_username)` & `lookup_user_by_handle(p_handle)` — exact `@username` or 8-char friend code match only (max 1 row, zero global name scraping).
  - `send_friend_request`, `respond_friend_request`, `cancel_friend_request`, `rotate_invite_token()`, `connect_via_invite_qr(p_friend_id, p_token)` (token-verified).
  - `get_social_graph()` — single-roundtrip `my_profile` (`upi_id`, `username`, `invite_token`), accepted friends, incoming/outgoing requests, shared activity feed, and co-diner suggestions.
  - `get_related_profiles(p_user_ids)` — exposes `upi_id` strictly to self, **accepted** friends, shared room/group participants, or ledger counterparties.
  - `get_friend_dossier(p_friend_id)` & `get_personal_insights(p_days)` — full Free + Pro insights (KPIs, 6-month trend, top companions, savings/discounts, Model A+B tax & S.C. audit, case-insensitive venue overhead %, spending rhythm, top receivables).
  - `search_venues(search_term)` & `search_venue_items(p_venue_name, p_search_term)`.
- **Privileged `service_role`-Only RPCs (`PUBLIC`/`anon`/`authenticated` Revoked):**
  - `consume_ai_scan_quota` (`FOR UPDATE` row-locked monthly reset; 3/mo free, 300/mo Pro fair-use ceiling), `refund_ai_scan_quota`, and `prune_stale_data`.
- **Triggers:** `on_auth_user_created`, `trigger_enroll_session_host`, `trigger_enroll_linked_member`, `trigger_enroll_trip_host`, `trigger_enroll_linked_trip_member`, `trigger_harvest_venue`, `trigger_lock_guard_{items,claims,tax_presets}`, `trigger_protect_profile_billing`, `trigger_protect_ledger_immutable`, `trigger_protect_member_payment`, and DDL event trigger `rls_auto_enable`.

---

## 4. RLS, Least-Privilege Grants & Realtime Publication

- **RLS Enforcement:** All 18 public tables enforce RLS. `anon` has zero table-level privileges on user/session/group tables. `TRUNCATE`, `TRIGGER`, `REFERENCES`, and `MAINTAIN` are revoked from `anon` and `authenticated` across all tables; `venues` write grants are revoked from `anon` and `authenticated`; `payment_events` and `pin_attempt_logs` are `service_role` only.
- **Realtime Publication (`supabase_realtime`):** All 11 live tables are published — `sessions`, `items`, `members`, `claims`, `tax_presets`, `ledger`, `connections`, `profiles`, `trips`, `trip_members`, and `trip_participants`.
