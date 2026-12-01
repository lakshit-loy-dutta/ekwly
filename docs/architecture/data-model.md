# Ekwly — Database Schema, Views, Triggers & RLS Model

> **Source of Truth:** Verified against live production migrations through Stage 6B (December 1, 2026).

---

## 1. Tables & Constraints (`public` Schema)

| Table                      | Primary Key             | Key Foreign Keys & Cascades                                                       | Constraints & Replica Identity                                                                                                                          |
| :------------------------- | :---------------------- | :-------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **`profiles`**             | `id` (`uuid`)           | `id -> auth.users(id) ON DELETE CASCADE`                                          | Billing/quota columns locked to `service_role` by `trigger_protect_profile_billing`                                                                     |
| **`trips`**                | `id` (`text`)           | `host_id -> auth.users(id) ON DELETE SET NULL`                                    | `grouping_mode CHECK IN ('by_day', 'continuous')`; `status CHECK IN ('active', 'settled', 'archived')`; `REPLICA IDENTITY FULL`                         |
| **`trip_secrets`**         | `trip_id` (`text`)      | `trip_id -> trips(id) ON DELETE CASCADE`                                          | Stores trip join `pin`; readable/writable strictly by trip host or `SECURITY DEFINER` RPCs                                                              |
| **`trip_participants`**    | `(trip_id, user_id)`    | `trip_id -> trips(id) CASCADE`; `user_id -> auth.users(id) CASCADE`               | `role CHECK IN ('host', 'member')`; indexed on `user_id`; governs trip & child-session RLS; `REPLICA IDENTITY FULL`                                     |
| **`trip_members`**         | `id` (`uuid`)           | `trip_id -> trips(id) CASCADE`; `user_id -> profiles(id) SET NULL`                | Persistent crew roster (Ekwly users + guests) pre-populated into child bills/expenses; `REPLICA IDENTITY FULL`                                          |
| **`sessions`**             | `id` (`text`)           | `host_id -> auth.users(id) SET NULL`; `trip_id -> trips(id) SET NULL`             | `status CHECK`, `session_kind CHECK IN ('bill', 'quick')`, `service_charge_rate CHECK [0..100]`, `round_off_override`, `expense_category`, `expense_at` |
| **`session_participants`** | `(session_id, user_id)` | `session_id -> sessions(id) CASCADE`; `user_id -> auth.users(id) CASCADE`         | `role CHECK IN ('host', 'member')`; indexed on `user_id`; governs room-scoped RLS                                                                       |
| **`session_secrets`**      | `session_id` (`text`)   | `session_id -> sessions(id) ON DELETE CASCADE`                                    | Stores room `pin`; readable/writable strictly by room host or `SECURITY DEFINER` RPCs                                                                   |
| **`tax_presets`**          | `id` (`uuid`)           | `session_id -> sessions(id) ON DELETE CASCADE`                                    | `CHECK (rate >= 0 AND rate <= 100)`; `REPLICA IDENTITY FULL`                                                                                            |
| **`items`**                | `id` (`uuid`)           | `session_id -> sessions(id) CASCADE`; `tax_preset_id -> tax_presets(id) SET NULL` | `CHECK (qty > 0)`, `CHECK (price >= 0)`; `REPLICA IDENTITY FULL`                                                                                        |
| **`members`**              | `id` (`uuid`)           | `session_id -> sessions(id) CASCADE`; `user_id -> profiles(id) SET NULL`          | `CHECK (paid_amount >= 0)`; protected by `trigger_protect_member_payment`; `REPLICA IDENTITY FULL`                                                      |
| **`claims`**               | `(item_id, member_id)`  | `item_id`, `member_id`, `session_id` `ON DELETE CASCADE`                          | Indexed on `session_id` & `member_id`; `REPLICA IDENTITY FULL`                                                                                          |
| **`ledger`**               | `id` (`uuid`)           | `session_id CASCADE`; `creditor_id`/`debtor_id SET NULL`                          | `CHECK (amount >= 0)`; amounts/counterparties locked by `trigger_protect_ledger_immutable`; `REPLICA IDENTITY FULL`                                     |
| **`connections`**          | `(user_id, friend_id)`  | `user_id`/`friend_id -> auth.users(id) CASCADE`                                   | Unique unordered pair index `idx_connections_unique_pair`                                                                                               |
| **`venues`**               | `id` (`uuid`)           | None                                                                              | Unique `normalized_name`; write grants revoked from `anon`/`authenticated` (written only via trigger)                                                   |
| **`payment_events`**       | `id` (`uuid`)           | `user_id -> profiles(id) ON DELETE SET NULL`                                      | `UNIQUE(provider_payment_id)`, `CHECK (amount_paise > 0)`; `service_role` only                                                                          |

---

## 2. Views (`security_invoker = true`, `anon` Revoked)

- **`public.global_ledger`:** Aggregates unsettled (`settled = false`) `public.ledger` rows using `public.get_profile_display_name(uuid)` + fallback names while preserving `security_invoker = true`.
- **`public.personal_analytics`:** Unions settled debtor ledger spend with locked-session net payer spend per `(user_id, venue_name)`.

---

## 3. Functions, RPCs & Triggers (`SET search_path TO 'public'`)

- **Session Lifecycle RPCs (`authenticated` + `service_role`):**
  - `create_session_room(p_id, p_pin, p_name, p_trip_id)` — atomic session, secret, host participant, crew/host member population, and default tax presets creation.
  - `join_session_with_pin(p_session_id, p_pin)` (and alias `verify_session_pin`) & `get_host_session_pin(p_session_id)`.
  - `replace_session_ledger(p_session_id, p_entries)`, `unlock_session_room(p_session_id)`, `replace_session_tax_presets(p_session_id, p_presets)`, and `import_splitwise_balances(p_session_id, p_entries)`.
  - `is_session_host(p_session_id)` & `is_session_participant(p_session_id)` (includes parent Trip participants).
- **Shared Trip & Outing RPCs (`authenticated` + `service_role`):**
  - `create_trip_workspace(p_id, p_pin, p_name, p_grouping_mode, p_start_date, p_end_date, p_members)` — atomic trip, secret, host enrollment, and crew roster creation.
  - `join_trip_with_pin(p_trip_id, p_pin)` & `get_trip_host_pin(p_trip_id)`.
  - `add_trip_quick_expense(p_trip_id, p_session_id, p_title, p_category, p_expense_at, p_payers, p_shares)` — enforces payer/share conservation and writes locked `sessions`, `members`, and minimized `ledger` rows atomically.
  - `link_session_to_trip(p_session_id, p_trip_id)` & `settle_trip_ledger(p_trip_id, p_party_a_id, p_party_a_name, p_party_b_id, p_party_b_name)`.
  - `is_trip_host(p_trip_id)` & `is_trip_participant(p_trip_id)`.
- **Profile, Analytics & Discovery RPCs (`authenticated` + `service_role`):**
  - `search_public_profiles(p_query)` (no PII), `get_related_profiles(p_user_ids)` (self, friends, room/trip co-participants, ledger counterparties), `get_profile_display_name(p_user_id)`.
  - `get_personal_category_audit()` — server-side Food vs. Liquor vs. GST/VAT/SC aggregation.
  - `get_friend_dossier(p_friend_id)` — single round-trip shared outings, top venue, recent bills, and bilateral balance lookup.
  - `search_venues(search_term)` & `search_venue_items(p_venue_name, p_search_term)` (accelerated by `idx_sessions_venue_name_norm`).
- **Privileged `service_role`-Only RPCs (`PUBLIC`/`anon`/`authenticated` Revoked):**
  - `consume_ai_scan_quota(p_user_id, p_monthly_limit, p_pro_fair_use_limit)` (`FOR UPDATE` row-locked monthly reset; 3/mo free, 300/mo Pro fair-use ceiling) and `refund_ai_scan_quota(p_user_id)`.
  - `prune_stale_data()` (scheduled server-side via `pg_cron`).
- **Triggers:** `on_auth_user_created`, `trigger_enroll_session_host`, `trigger_enroll_linked_member`, `trigger_enroll_trip_host`, `trigger_enroll_linked_trip_member`, `trigger_harvest_venue`, `trigger_lock_guard_{items,claims,tax_presets}`, `trigger_protect_profile_billing`, `trigger_protect_ledger_immutable`, `trigger_protect_member_payment`, and DDL event trigger `ensure_rls`.

---

## 4. RLS, Least-Privilege Grants & Realtime Publication

- **RLS Enforcement:** All 16 public tables enforce RLS. `anon` has zero table-level privileges on user/session/trip tables. `TRUNCATE`, `TRIGGER`, `REFERENCES`, and `MAINTAIN` are revoked from `anon` and `authenticated`; `venues` write grants are revoked from `anon` and `authenticated`.
- **Realtime Publication (`supabase_realtime`):** All 11 live tables are published — `sessions`, `items`, `members`, `claims`, `tax_presets`, `ledger`, `connections`, `profiles`, `trips`, `trip_members`, and `trip_participants`.
