-- ============================================================================
-- STAGE 7F: Pre-Launch Security Hardening, Atomic Multiplayer Claims,
-- Optimized Insights/Social RPCs & Cloud-Synced Saved Squads
-- ============================================================================

-- 1. Rotatable Friend QR Invite Token (Fixes AUD-34 IDOR / UPI Privacy Bypass)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS invite_token text;

UPDATE public.profiles
SET invite_token = encode(extensions.gen_random_bytes(9), 'hex')
WHERE invite_token IS NULL OR length(trim(invite_token)) < 12;

ALTER TABLE public.profiles
  ALTER COLUMN invite_token SET DEFAULT encode(extensions.gen_random_bytes(9), 'hex'),
  ALTER COLUMN invite_token SET NOT NULL;

CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_name text;
  v_base text;
  v_handle text := NULL;
BEGIN
  v_name := COALESCE(NEW.raw_user_meta_data->>'full_name', 'Guest ' || substr(NEW.id::text, 1, 5));
  IF COALESCE(NEW.is_anonymous, false) = false THEN
    v_base := regexp_replace(
      lower(COALESCE(NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''), v_name, 'user')),
      '[^a-z0-9_.]',
      '',
      'g'
    );
    v_base := left(CASE WHEN length(v_base) < 3 THEN 'user_' || v_base ELSE v_base END, 18);
    v_handle := v_base;
    IF EXISTS (SELECT 1 FROM public.profiles WHERE lower(username) = lower(v_handle)) THEN
      v_handle := left(v_base, 18) || '_' || substr(replace(NEW.id::text, '-', ''), 1, 4);
    END IF;
  END IF;

  INSERT INTO public.profiles (id, name, avatar_url, email, username, invite_token)
  VALUES (
    NEW.id,
    v_name,
    NEW.raw_user_meta_data->>'avatar_url',
    NEW.email,
    v_handle,
    encode(extensions.gen_random_bytes(9), 'hex')
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        username = COALESCE(public.profiles.username, EXCLUDED.username),
        invite_token = COALESCE(public.profiles.invite_token, EXCLUDED.invite_token);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.rotate_invite_token() RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_token text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in required.';
  END IF;
  v_token := encode(extensions.gen_random_bytes(9), 'hex');
  UPDATE public.profiles
  SET invite_token = v_token, updated_at = now()
  WHERE id = v_uid;
  RETURN v_token;
END;
$$;

-- Drop old 1-arg signature so callers cannot bypass the invite token check
DROP FUNCTION IF EXISTS public.connect_via_invite_qr(uuid);

CREATE OR REPLACE FUNCTION public.connect_via_invite_qr(p_friend_id uuid, p_token text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clean_token text := trim(COALESCE(p_token, ''));
  v_existing record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in required.';
  END IF;
  IF p_friend_id IS NULL OR p_friend_id = v_uid THEN
    RAISE EXCEPTION 'Invalid friend QR.';
  END IF;
  IF length(v_clean_token) < 12 THEN
    RAISE EXCEPTION 'Invalid or outdated friend QR. Ask your friend to share a fresh QR.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = p_friend_id
      AND p.invite_token = v_clean_token
  ) THEN
    RAISE EXCEPTION 'Invalid or expired friend QR.';
  END IF;

  SELECT * INTO v_existing
  FROM public.connections c
  WHERE (c.user_id = v_uid AND c.friend_id = p_friend_id)
     OR (c.user_id = p_friend_id AND c.friend_id = v_uid)
  LIMIT 1;

  IF FOUND THEN
    IF v_existing.status = 'accepted' THEN
      RETURN 'already_friends';
    END IF;
    UPDATE public.connections
    SET status = 'accepted', updated_at = now()
    WHERE user_id = v_existing.user_id AND friend_id = v_existing.friend_id;
    RETURN 'connected';
  END IF;

  INSERT INTO public.connections (user_id, friend_id, status, updated_at)
  VALUES (v_uid, p_friend_id, 'accepted', now());
  RETURN 'connected';
END;
$$;

-- 2. Revoke Excess Trip Table Grants, Drop Legacy Column & Dead RPCs (AUD-36, AUD-40)
REVOKE ALL ON TABLE public.trips FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.trips TO authenticated;
GRANT ALL ON TABLE public.trips TO service_role;

REVOKE ALL ON TABLE public.trip_members FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.trip_members TO authenticated;
GRANT ALL ON TABLE public.trip_members TO service_role;

REVOKE ALL ON TABLE public.trip_participants FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.trip_participants TO authenticated;
GRANT ALL ON TABLE public.trip_participants TO service_role;

REVOKE ALL ON TABLE public.trip_secrets FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.trip_secrets TO authenticated;
GRANT ALL ON TABLE public.trip_secrets TO service_role;

ALTER TABLE public.sessions DROP COLUMN IF EXISTS pin;

DROP FUNCTION IF EXISTS public.get_personal_category_audit();
DROP FUNCTION IF EXISTS public.search_public_profiles(text);

-- 3. Enable REPLICA IDENTITY FULL for Realtime DELETE & Friend Request Sync (AUD-37)
ALTER TABLE public.sessions REPLICA IDENTITY FULL;
ALTER TABLE public.connections REPLICA IDENTITY FULL;

-- 4. PIN Brute-Force Rate Limiting for Room & Group Join RPCs (AUD-36)
CREATE TABLE IF NOT EXISTS public.pin_attempt_logs (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_kind text NOT NULL CHECK (target_kind IN ('session', 'trip')),
  target_id text NOT NULL,
  failed_count integer NOT NULL DEFAULT 0,
  last_attempt_at timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz,
  PRIMARY KEY (user_id, target_kind, target_id)
);

ALTER TABLE public.pin_attempt_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.pin_attempt_logs FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.pin_attempt_logs TO service_role;

CREATE OR REPLACE FUNCTION public.join_session_with_pin(p_session_id text, p_pin text DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_valid boolean;
  v_log record;
  v_next_fails integer;
BEGIN
  IF v_uid IS NULL OR NULLIF(trim(COALESCE(p_session_id, '')), '') IS NULL THEN
    RETURN false;
  END IF;

  -- Returning hosts and already-enrolled participants bypass PIN & rate limiter
  IF public.is_session_participant(p_session_id) THEN
    RETURN true;
  END IF;

  IF p_pin IS NULL OR trim(p_pin) = '' THEN
    RETURN false;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('pin_session:' || v_uid::text || ':' || p_session_id));

  SELECT * INTO v_log
  FROM public.pin_attempt_logs
  WHERE user_id = v_uid AND target_kind = 'session' AND target_id = p_session_id;

  IF FOUND AND v_log.locked_until IS NOT NULL AND v_log.locked_until > now() THEN
    RETURN false;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.session_secrets ss
    WHERE ss.session_id = p_session_id AND ss.pin = trim(p_pin)
  ) INTO v_valid;

  IF v_valid THEN
    DELETE FROM public.pin_attempt_logs
    WHERE user_id = v_uid AND target_kind = 'session' AND target_id = p_session_id;

    INSERT INTO public.session_participants (session_id, user_id, role)
    VALUES (p_session_id, v_uid, 'member')
    ON CONFLICT (session_id, user_id) DO NOTHING;
    RETURN true;
  END IF;

  v_next_fails := CASE
    WHEN v_log IS NULL OR v_log.last_attempt_at < (now() - INTERVAL '15 minutes') THEN 1
    ELSE v_log.failed_count + 1
  END;

  INSERT INTO public.pin_attempt_logs (user_id, target_kind, target_id, failed_count, last_attempt_at, locked_until)
  VALUES (
    v_uid,
    'session',
    p_session_id,
    v_next_fails,
    now(),
    CASE WHEN v_next_fails >= 5 THEN now() + INTERVAL '15 minutes' ELSE NULL END
  )
  ON CONFLICT (user_id, target_kind, target_id) DO UPDATE
    SET failed_count = EXCLUDED.failed_count,
        last_attempt_at = EXCLUDED.last_attempt_at,
        locked_until = EXCLUDED.locked_until;

  RETURN false;
END;
$$;

CREATE OR REPLACE FUNCTION public.join_trip_with_pin(p_trip_id text, p_pin text DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_valid boolean;
  v_log record;
  v_next_fails integer;
BEGIN
  IF v_uid IS NULL OR NULLIF(trim(COALESCE(p_trip_id, '')), '') IS NULL THEN
    RETURN false;
  END IF;

  IF public.is_trip_participant(p_trip_id) THEN
    RETURN true;
  END IF;

  IF p_pin IS NULL OR trim(p_pin) = '' THEN
    RETURN false;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('pin_trip:' || v_uid::text || ':' || p_trip_id));

  SELECT * INTO v_log
  FROM public.pin_attempt_logs
  WHERE user_id = v_uid AND target_kind = 'trip' AND target_id = p_trip_id;

  IF FOUND AND v_log.locked_until IS NOT NULL AND v_log.locked_until > now() THEN
    RETURN false;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.trip_secrets ts
    WHERE ts.trip_id = p_trip_id AND ts.pin = trim(p_pin)
  ) INTO v_valid;

  IF v_valid THEN
    DELETE FROM public.pin_attempt_logs
    WHERE user_id = v_uid AND target_kind = 'trip' AND target_id = p_trip_id;

    INSERT INTO public.trip_participants (trip_id, user_id, role)
    VALUES (p_trip_id, v_uid, 'member')
    ON CONFLICT (trip_id, user_id) DO NOTHING;
    RETURN true;
  END IF;

  v_next_fails := CASE
    WHEN v_log IS NULL OR v_log.last_attempt_at < (now() - INTERVAL '15 minutes') THEN 1
    ELSE v_log.failed_count + 1
  END;

  INSERT INTO public.pin_attempt_logs (user_id, target_kind, target_id, failed_count, last_attempt_at, locked_until)
  VALUES (
    v_uid,
    'trip',
    p_trip_id,
    v_next_fails,
    now(),
    CASE WHEN v_next_fails >= 5 THEN now() + INTERVAL '15 minutes' ELSE NULL END
  )
  ON CONFLICT (user_id, target_kind, target_id) DO UPDATE
    SET failed_count = EXCLUDED.failed_count,
        last_attempt_at = EXCLUDED.last_attempt_at,
        locked_until = EXCLUDED.locked_until;

  RETURN false;
END;
$$;

-- Include pin_attempt_logs cleanup inside scheduled prune_stale_data()
CREATE OR REPLACE FUNCTION public.prune_stale_data() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  DELETE FROM public.claims WHERE trim(value) = '' OR trim(value) = '0';
  DELETE FROM public.pin_attempt_logs WHERE last_attempt_at < (now() - INTERVAL '1 day');

  DELETE FROM public.sessions s
  WHERE s.status = 'draft'
    AND s.created_at < (now() - INTERVAL '30 days')
    AND NOT EXISTS (SELECT 1 FROM public.ledger l WHERE l.session_id = s.id);

  DELETE FROM auth.users u
  WHERE u.is_anonymous = true
    AND u.created_at < (now() - INTERVAL '30 days')
    AND NOT EXISTS (SELECT 1 FROM public.sessions s WHERE s.host_id = u.id)
    AND NOT EXISTS (
      SELECT 1 FROM public.ledger l
      WHERE l.creditor_id = u.id OR l.debtor_id = u.id
    );
END;
$$;

-- 5. Atomic Multiplayer Dish Claim Toggle RPC (Fixes AUD-37 Last-Write-Wins Race)
-- Pass p_member_id = NULL to atomically toggle "All" members on the item.
CREATE OR REPLACE FUNCTION public.toggle_item_claim(
  p_session_id text,
  p_item_id uuid,
  p_member_id uuid DEFAULT NULL
)
RETURNS SETOF public.claims
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_status text;
  v_item_qty numeric;
  v_all_member_ids uuid[];
  v_claimed_ids uuid[];
  v_next_ids uuid[];
  v_count integer;
  v_a bigint;
  v_b bigint;
  v_tmp bigint;
  v_num bigint;
  v_den bigint;
  v_fraction text;
BEGIN
  IF v_uid IS NULL OR NOT public.is_session_participant(p_session_id) THEN
    RAISE EXCEPTION 'You must be a participant of this session to claim items.';
  END IF;

  SELECT s.status INTO v_status FROM public.sessions s WHERE s.id = p_session_id;
  IF v_status = 'locked' THEN
    RAISE EXCEPTION 'This bill is locked. Unlock the room before modifying claims.';
  END IF;

  -- Row-level lock on the item serializes concurrent taps from multiple phones
  SELECT i.qty INTO v_item_qty
  FROM public.items i
  WHERE i.id = p_item_id AND i.session_id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Item not found in this session.';
  END IF;

  SELECT COALESCE(array_agg(m.id ORDER BY m.id), ARRAY[]::uuid[])
  INTO v_all_member_ids
  FROM public.members m
  WHERE m.session_id = p_session_id;

  IF array_length(v_all_member_ids, 1) IS NULL THEN
    RETURN;
  END IF;

  IF p_member_id IS NOT NULL AND NOT (p_member_id = ANY(v_all_member_ids)) THEN
    RAISE EXCEPTION 'Member does not belong to this session.';
  END IF;

  SELECT COALESCE(array_agg(c.member_id), ARRAY[]::uuid[])
  INTO v_claimed_ids
  FROM public.claims c
  WHERE c.session_id = p_session_id
    AND c.item_id = p_item_id
    AND public.parse_claim_qty(c.value) > 0;

  IF p_member_id IS NULL THEN
    -- Toggle ALL members
    IF (SELECT COUNT(*) FROM unnest(v_all_member_ids) AS mid WHERE mid = ANY(v_claimed_ids))
       = array_length(v_all_member_ids, 1) THEN
      v_next_ids := ARRAY[]::uuid[];
    ELSE
      v_next_ids := v_all_member_ids;
    END IF;
  ELSE
    -- Toggle single member while preserving everyone else's current claims
    IF p_member_id = ANY(v_claimed_ids) THEN
      SELECT COALESCE(array_agg(mid), ARRAY[]::uuid[])
      INTO v_next_ids
      FROM unnest(v_claimed_ids) AS mid
      WHERE mid <> p_member_id AND mid = ANY(v_all_member_ids);
    ELSE
      SELECT COALESCE(array_agg(DISTINCT mid), ARRAY[]::uuid[])
      INTO v_next_ids
      FROM (
        SELECT unnest(v_claimed_ids) AS mid
        UNION
        SELECT p_member_id AS mid
      ) u
      WHERE u.mid = ANY(v_all_member_ids);
    END IF;
  END IF;

  v_count := COALESCE(array_length(v_next_ids, 1), 0);

  IF v_count = 0 THEN
    DELETE FROM public.claims
    WHERE session_id = p_session_id AND item_id = p_item_id;
    RETURN;
  END IF;

  -- Compute clean fraction string matching client utils.getFractionString()
  IF v_item_qty = floor(v_item_qty) AND v_item_qty >= 1 THEN
    v_a := v_item_qty::bigint;
    v_b := v_count::bigint;
    WHILE v_b <> 0 LOOP
      v_tmp := v_a % v_b;
      v_a := v_b;
      v_b := v_tmp;
    END LOOP;
    v_num := v_item_qty::bigint / GREATEST(1, v_a);
    v_den := v_count::bigint / GREATEST(1, v_a);
    v_fraction := CASE WHEN v_den = 1 THEN v_num::text ELSE v_num::text || '/' || v_den::text END;
  ELSE
    v_fraction := regexp_replace(
      trim(to_char(ROUND(v_item_qty / v_count, 2), 'FM999999990.00')),
      '\.?0+$',
      ''
    );
  END IF;

  DELETE FROM public.claims
  WHERE session_id = p_session_id
    AND item_id = p_item_id
    AND NOT (member_id = ANY(v_next_ids));

  INSERT INTO public.claims (session_id, item_id, member_id, value)
  SELECT p_session_id, p_item_id, mid, v_fraction
  FROM unnest(v_next_ids) AS mid
  ON CONFLICT (item_id, member_id) DO UPDATE
    SET value = EXCLUDED.value;

  RETURN QUERY
  SELECT * FROM public.claims
  WHERE session_id = p_session_id AND item_id = p_item_id;
END;
$$;

-- 6. Consolidated Single-Roundtrip get_social_graph() (Fixes AUD-40)
CREATE OR REPLACE FUNCTION public.get_social_graph()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_my_profile jsonb;
  v_friends jsonb;
  v_incoming jsonb;
  v_outgoing jsonb;
  v_activity jsonb;
  v_suggestions jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'my_profile', NULL,
      'friends', '[]'::jsonb,
      'incoming_requests', '[]'::jsonb,
      'outgoing_requests', '[]'::jsonb,
      'recent_activity', '[]'::jsonb,
      'suggestions', '[]'::jsonb
    );
  END IF;

  SELECT jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'username', p.username,
    'upi_id', p.upi_id,
    'invite_token', p.invite_token
  )
  INTO v_my_profile
  FROM public.profiles p
  WHERE p.id = v_uid;

  SELECT COALESCE(jsonb_agg(row_to_json(f) ORDER BY f.name ASC), '[]'::jsonb)
  INTO v_friends
  FROM (
    SELECT
      p.id,
      COALESCE(p.name, 'Ekwly User') AS name,
      p.username,
      p.avatar_url,
      p.upi_id,
      c.updated_at AS connected_at
    FROM public.connections c
    JOIN public.profiles p
      ON p.id = CASE WHEN c.user_id = v_uid THEN c.friend_id ELSE c.user_id END
    WHERE c.status = 'accepted'
      AND (c.user_id = v_uid OR c.friend_id = v_uid)
  ) f;

  SELECT COALESCE(jsonb_agg(row_to_json(inc) ORDER BY inc.created_at DESC), '[]'::jsonb)
  INTO v_incoming
  FROM (
    SELECT
      p.id,
      COALESCE(p.name, 'Ekwly User') AS name,
      p.username,
      p.avatar_url,
      c.created_at
    FROM public.connections c
    JOIN public.profiles p ON p.id = c.user_id
    WHERE c.friend_id = v_uid AND c.status = 'pending'
  ) inc;

  SELECT COALESCE(jsonb_agg(row_to_json(outg) ORDER BY outg.created_at DESC), '[]'::jsonb)
  INTO v_outgoing
  FROM (
    SELECT
      p.id,
      COALESCE(p.name, 'Ekwly User') AS name,
      p.username,
      p.avatar_url,
      c.created_at
    FROM public.connections c
    JOIN public.profiles p ON p.id = c.friend_id
    WHERE c.user_id = v_uid AND c.status = 'pending'
  ) outg;

  -- Co-diners from shared rooms who are not yet friends or pending (no UPI ID exposed)
  WITH known_users AS (
    SELECT v_uid AS uid
    UNION
    SELECT CASE WHEN c.user_id = v_uid THEN c.friend_id ELSE c.user_id END AS uid
    FROM public.connections c
    WHERE c.user_id = v_uid OR c.friend_id = v_uid
  ),
  my_recent_sessions AS (
    SELECT m.session_id AS id
    FROM public.members m
    WHERE m.user_id = v_uid
    UNION
    SELECT s.id
    FROM public.sessions s
    WHERE s.host_id = v_uid
    LIMIT 60
  ),
  co_diners AS (
    SELECT
      m.user_id,
      COUNT(DISTINCT m.session_id)::integer AS shared_count
    FROM my_recent_sessions ms
    JOIN public.members m ON m.session_id = ms.id
    WHERE m.user_id IS NOT NULL
      AND m.user_id NOT IN (SELECT uid FROM known_users)
    GROUP BY m.user_id
    ORDER BY shared_count DESC
    LIMIT 6
  )
  SELECT COALESCE(jsonb_agg(row_to_json(sug) ORDER BY sug.shared_count DESC, sug.name ASC), '[]'::jsonb)
  INTO v_suggestions
  FROM (
    SELECT
      p.id,
      p.name,
      p.username,
      p.avatar_url,
      cd.shared_count
    FROM co_diners cd
    JOIN public.profiles p ON p.id = cd.user_id
    WHERE NULLIF(trim(COALESCE(p.name, '')), '') IS NOT NULL
      AND p.name !~* '^Guest\s+[0-9a-f]{5}$'
  ) sug;

  WITH raw_events AS (
    SELECT
      'bill:' || s.id AS id,
      'bill'::text AS kind,
      COALESCE(NULLIF(trim(s.venue_name), ''), NULLIF(trim(s.name), ''), 'Shared bill') AS title,
      CASE
        WHEN s.host_id = v_uid THEN 'You hosted · ' || s.status
        ELSE 'Hosted by ' || COALESCE(public.get_profile_display_name(s.host_id), 'a friend')
      END AS subtitle,
      s.id AS ref_id,
      s.created_at
    FROM public.sessions s
    WHERE s.session_kind = 'bill'
      AND s.trip_id IS NULL
      AND COALESCE(s.venue_name, '') <> 'Splitwise CSV Migration'
      AND public.is_session_participant(s.id)
      AND (SELECT COUNT(*) FROM public.members m WHERE m.session_id = s.id) > 1

    UNION ALL

    SELECT
      'trip:' || t.id AS id,
      CASE WHEN t.grouping_mode = 'continuous' THEN 'hangout' ELSE 'vacation' END AS kind,
      t.name AS title,
      CASE
        WHEN t.host_id = v_uid THEN 'You started this ' || CASE WHEN t.grouping_mode = 'continuous' THEN 'hangout' ELSE 'vacation' END
        ELSE 'Shared by ' || COALESCE(public.get_profile_display_name(t.host_id), 'a friend')
      END AS subtitle,
      t.id AS ref_id,
      t.created_at
    FROM public.trips t
    WHERE public.is_trip_participant(t.id)

    UNION ALL

    SELECT
      'settled:' || l.id::text AS id,
      'settled'::text AS kind,
      CASE
        WHEN l.creditor_id = v_uid THEN COALESCE(public.get_profile_display_name(l.debtor_id), l.debtor_fallback_name, 'Friend') || ' paid you'
        ELSE 'You paid ' || COALESCE(public.get_profile_display_name(l.creditor_id), l.creditor_fallback_name, 'Friend')
      END AS title,
      '₹' || trim(to_char(ROUND(l.amount, 2), 'FM999999990.00')) || ' settled' AS subtitle,
      l.session_id AS ref_id,
      l.created_at
    FROM public.ledger l
    WHERE l.settled = true
      AND (l.creditor_id = v_uid OR l.debtor_id = v_uid)
  )
  SELECT COALESCE(jsonb_agg(row_to_json(ev)), '[]'::jsonb)
  INTO v_activity
  FROM (
    SELECT * FROM raw_events
    ORDER BY created_at DESC
    LIMIT 10
  ) ev;

  RETURN jsonb_build_object(
    'my_profile', v_my_profile,
    'friends', v_friends,
    'incoming_requests', v_incoming,
    'outgoing_requests', v_outgoing,
    'recent_activity', v_activity,
    'suggestions', v_suggestions
  );
END;
$$;

-- 7. Optimized get_personal_insights() — Model B S.C. Tax, Case-Insensitive Venues & Hash-Joined CTEs (AUD-40)
CREATE OR REPLACE FUNCTION public.get_personal_insights(p_days integer DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_cutoff timestamptz := CASE
    WHEN p_days IS NOT NULL AND p_days > 0 THEN now() - make_interval(days => p_days)
    ELSE NULL
  END;
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN NULL;
  END IF;

  WITH creditor_ledger_totals AS (
    SELECT l.session_id, SUM(l.amount) AS receivable_sum
    FROM public.ledger l
    WHERE l.creditor_id = v_uid
    GROUP BY l.session_id
  ),
  spend_rows AS (
    SELECT
      s.id AS session_id,
      COALESCE(NULLIF(trim(s.venue_name), ''), NULLIF(trim(s.name), ''), 'Dining bill') AS venue_name,
      lower(trim(COALESCE(NULLIF(trim(s.venue_name), ''), NULLIF(trim(s.name), ''), 'Dining bill'))) AS venue_key,
      COALESCE(s.expense_at, s.created_at) AS event_at,
      s.trip_id,
      t.grouping_mode,
      l.amount AS spent
    FROM public.ledger l
    JOIN public.sessions s ON l.session_id = s.id
    LEFT JOIN public.trips t ON t.id = s.trip_id
    WHERE l.settled = true
      AND l.debtor_id = v_uid
      AND COALESCE(s.venue_name, '') <> 'Splitwise CSV Migration'

    UNION ALL

    SELECT
      s.id AS session_id,
      COALESCE(NULLIF(trim(s.venue_name), ''), NULLIF(trim(s.name), ''), 'Dining bill') AS venue_name,
      lower(trim(COALESCE(NULLIF(trim(s.venue_name), ''), NULLIF(trim(s.name), ''), 'Dining bill'))) AS venue_key,
      COALESCE(s.expense_at, s.created_at) AS event_at,
      s.trip_id,
      t.grouping_mode,
      GREATEST(0::numeric, m.paid_amount - COALESCE(clt.receivable_sum, 0::numeric)) AS spent
    FROM public.members m
    JOIN public.sessions s ON m.session_id = s.id
    LEFT JOIN public.trips t ON t.id = s.trip_id
    LEFT JOIN creditor_ledger_totals clt ON clt.session_id = s.id
    WHERE s.status = 'locked'
      AND m.user_id = v_uid
      AND m.paid_amount > 0
      AND COALESCE(s.venue_name, '') <> 'Splitwise CSV Migration'
  ),
  filtered_spend AS (
    SELECT * FROM spend_rows
    WHERE spent > 0
      AND (v_cutoff IS NULL OR event_at >= v_cutoff)
  ),
  my_sessions AS (
    SELECT
      s.id,
      s.host_id,
      COALESCE(NULLIF(trim(s.venue_name), ''), NULLIF(trim(s.name), ''), 'Dining bill') AS venue_name,
      lower(trim(COALESCE(NULLIF(trim(s.venue_name), ''), NULLIF(trim(s.name), ''), 'Dining bill'))) AS venue_key,
      s.is_sc_applicable,
      s.service_charge_rate,
      s.sc_tax_preset_id,
      s.discount_type,
      s.discount_mode,
      COALESCE(s.discount_value, 0) AS discount_value,
      s.post_tax_discount_type,
      COALESCE(s.post_tax_discount_value, 0) AS post_tax_discount_value,
      COALESCE(s.expense_at, s.created_at) AS event_at
    FROM public.sessions s
    WHERE COALESCE(s.venue_name, '') <> 'Splitwise CSV Migration'
      AND (v_cutoff IS NULL OR COALESCE(s.expense_at, s.created_at) >= v_cutoff)
      AND (
        s.host_id = v_uid
        OR EXISTS (SELECT 1 FROM public.members m WHERE m.session_id = s.id AND m.user_id = v_uid)
      )
  ),
  session_eligible_base AS (
    SELECT
      ms.id AS session_id,
      COALESCE(SUM(
        CASE WHEN COALESCE(i.apply_discount, true) THEN
          GREATEST(
            0,
            (i.qty * i.price) - CASE
              WHEN i.discount_type = 'percentage' AND COALESCE(i.discount_value, 0) > 0
                THEN LEAST(i.qty * i.price, (i.qty * i.price) * (i.discount_value / 100.0))
              WHEN i.discount_type = 'flat' AND COALESCE(i.discount_value, 0) > 0
                THEN LEAST(i.qty * i.price, i.discount_value)
              ELSE 0
            END
          )
        ELSE 0 END
      ), 0) AS eligible_base,
      COALESCE(SUM(i.qty * i.price), 0) AS session_raw_base
    FROM my_sessions ms
    JOIN public.items i ON i.session_id = ms.id
    GROUP BY ms.id
  ),
  my_claims_by_item AS (
    SELECT
      m.session_id,
      c.item_id,
      SUM(public.parse_claim_qty(c.value)) AS my_claimed_qty
    FROM my_sessions ms
    JOIN public.members m ON m.session_id = ms.id AND m.user_id = v_uid
    JOIN public.claims c ON c.member_id = m.id AND c.session_id = ms.id
    GROUP BY m.session_id, c.item_id
  ),
  sessions_with_my_claims AS (
    SELECT DISTINCT session_id
    FROM my_claims_by_item
    WHERE my_claimed_qty > 0
  ),
  session_member_counts AS (
    SELECT m.session_id, COUNT(*)::numeric AS member_count
    FROM my_sessions ms
    JOIN public.members m ON m.session_id = ms.id
    GROUP BY m.session_id
  ),
  my_item_shares AS (
    SELECT
      ms.id AS session_id,
      ms.venue_key,
      CASE
        WHEN swc.session_id IS NOT NULL THEN
          LEAST(1::numeric, COALESCE(mcbi.my_claimed_qty, 0::numeric) / NULLIF(i.qty, 0))
        WHEN ms.host_id = v_uid THEN
          1::numeric / GREATEST(1::numeric, COALESCE(smc.member_count, 1::numeric))
        ELSE 0::numeric
      END AS share_ratio,
      GREATEST(0, COALESCE(i.qty, 1) * COALESCE(i.price, 0)) AS full_raw_base,
      CASE
        WHEN i.discount_type = 'percentage' AND COALESCE(i.discount_value, 0) > 0
          THEN LEAST(i.qty * i.price, (i.qty * i.price) * (i.discount_value / 100.0))
        WHEN i.discount_type = 'flat' AND COALESCE(i.discount_value, 0) > 0
          THEN LEAST(i.qty * i.price, i.discount_value)
        ELSE 0
      END AS full_item_disc,
      COALESCE(i.apply_discount, true) AS apply_discount,
      COALESCE(tp.rate, 5) AS tax_rate,
      (
        COALESCE(tp.rate, 5) > 5
        OR lower(COALESCE(tp.name, '')) ~ '(alcohol|liquor|vat|beer|wine|tobacco|sin|aerated)'
      ) AS is_liquor_or_sin,
      CASE
        WHEN ms.is_sc_applicable AND COALESCE(i.apply_sc, true) THEN
          CASE
            WHEN COALESCE(ms.service_charge_rate, 0) >= 0.5 THEN ms.service_charge_rate / 100.0
            ELSE GREATEST(0, COALESCE(ms.service_charge_rate, 0))
          END
        ELSE 0
      END AS sc_rate,
      COALESCE(ms.sc_tax_preset_id, 'inherit') AS sc_tax_mode,
      COALESCE(sc_tp.rate, 0) AS sc_independent_tax_rate,
      ms.discount_type,
      ms.discount_mode,
      ms.discount_value,
      ms.post_tax_discount_type,
      ms.post_tax_discount_value,
      seb.eligible_base,
      seb.session_raw_base
    FROM my_sessions ms
    JOIN public.items i ON i.session_id = ms.id
    JOIN session_eligible_base seb ON seb.session_id = ms.id
    LEFT JOIN public.tax_presets tp ON tp.id = i.tax_preset_id
    LEFT JOIN public.tax_presets sc_tp
      ON sc_tp.session_id = ms.id
     AND ms.sc_tax_preset_id IS NOT NULL
     AND ms.sc_tax_preset_id NOT IN ('inherit', 'none')
     AND sc_tp.id::text = ms.sc_tax_preset_id
    LEFT JOIN my_claims_by_item mcbi ON mcbi.session_id = ms.id AND mcbi.item_id = i.id
    LEFT JOIN sessions_with_my_claims swc ON swc.session_id = ms.id
    LEFT JOIN session_member_counts smc ON smc.session_id = ms.id
  ),
  computed_shares AS (
    SELECT
      session_id,
      venue_key,
      is_liquor_or_sin,
      (full_item_disc * share_ratio) AS my_item_disc,
      CASE
        WHEN discount_mode = 'pre-tax' AND discount_type <> 'none' AND discount_value > 0 AND apply_discount AND eligible_base > 0 THEN
          ((full_raw_base - full_item_disc) * share_ratio) * LEAST(
            1::numeric,
            (CASE WHEN discount_type = 'percentage' THEN eligible_base * (discount_value / 100.0) ELSE LEAST(eligible_base, discount_value) END) / eligible_base
          )
        ELSE 0
      END AS my_pre_tax_disc,
      ((full_raw_base - full_item_disc) * share_ratio) * (
        CASE
          WHEN discount_mode = 'pre-tax' AND discount_type <> 'none' AND discount_value > 0 AND apply_discount AND eligible_base > 0 THEN
            GREATEST(0, 1 - LEAST(
              1::numeric,
              (CASE WHEN discount_type = 'percentage' THEN eligible_base * (discount_value / 100.0) ELSE LEAST(eligible_base, discount_value) END) / eligible_base
            ))
          ELSE 1
        END
      ) AS my_eff_base,
      sc_rate,
      tax_rate,
      sc_tax_mode,
      sc_independent_tax_rate,
      post_tax_discount_type,
      post_tax_discount_value,
      discount_type,
      discount_mode,
      discount_value,
      session_raw_base,
      full_raw_base * share_ratio AS my_raw_base
    FROM my_item_shares
    WHERE share_ratio > 0
  ),
  sc_and_tax AS (
    SELECT
      session_id,
      venue_key,
      is_liquor_or_sin,
      my_eff_base,
      my_item_disc,
      my_pre_tax_disc,
      (my_eff_base * sc_rate) AS my_sc,
      (
        (my_eff_base * (tax_rate / 100.0)) +
        CASE
          WHEN sc_tax_mode = 'inherit' THEN (my_eff_base * sc_rate * (tax_rate / 100.0))
          WHEN sc_tax_mode <> 'none' THEN (my_eff_base * sc_rate * (sc_independent_tax_rate / 100.0))
          ELSE 0
        END
      ) AS my_tax,
      post_tax_discount_type,
      post_tax_discount_value,
      discount_type,
      discount_mode,
      discount_value,
      session_raw_base,
      my_raw_base
    FROM computed_shares
  ),
  taxed_shares AS (
    SELECT
      session_id,
      venue_key,
      is_liquor_or_sin,
      my_eff_base,
      my_item_disc,
      my_pre_tax_disc,
      my_sc,
      my_tax,
      CASE
        WHEN post_tax_discount_type <> 'none' AND post_tax_discount_value > 0 AND session_raw_base > 0 THEN
          CASE
            WHEN post_tax_discount_type = 'percentage'
              THEN (my_eff_base + my_sc + my_tax) * (post_tax_discount_value / 100.0)
            ELSE post_tax_discount_value * (my_raw_base / session_raw_base)
          END
        WHEN discount_mode = 'post-tax' AND discount_type <> 'none' AND discount_value > 0 AND session_raw_base > 0 THEN
          CASE
            WHEN discount_type = 'percentage'
              THEN (my_eff_base + my_sc + my_tax) * (discount_value / 100.0)
            ELSE discount_value * (my_raw_base / session_raw_base)
          END
        ELSE 0
      END AS my_post_tax_disc
    FROM sc_and_tax
  ),
  venue_overhead AS (
    SELECT
      venue_key,
      ROUND(
        CASE WHEN SUM(my_eff_base) > 0
          THEN (SUM(my_sc + my_tax) / SUM(my_eff_base)) * 100.0
          ELSE 0
        END,
        1
      ) AS overhead_pct
    FROM taxed_shares
    GROUP BY venue_key
  ),
  months_grid AS (
    SELECT generate_series(
      date_trunc('month', now()) - INTERVAL '5 months',
      date_trunc('month', now()),
      INTERVAL '1 month'
    ) AS month_start
  ),
  monthly_spend AS (
    SELECT
      date_trunc('month', sr.event_at) AS month_start,
      ROUND(COALESCE(SUM(sr.spent), 0), 2) AS total,
      COUNT(DISTINCT sr.session_id)::integer AS count
    FROM spend_rows sr
    WHERE sr.spent > 0
      AND sr.event_at >= date_trunc('month', now()) - INTERVAL '5 months'
    GROUP BY date_trunc('month', sr.event_at)
  ),
  monthly_agg AS (
    SELECT jsonb_agg(
      jsonb_build_object(
        'month_key', to_char(mg.month_start, 'YYYY-MM'),
        'month_label', to_char(mg.month_start, 'Mon'),
        'total', COALESCE(ms.total, 0),
        'count', COALESCE(ms.count, 0)
      )
      ORDER BY mg.month_start ASC
    ) AS rows
    FROM months_grid mg
    LEFT JOIN monthly_spend ms ON ms.month_start = mg.month_start
  ),
  top_venues AS (
    SELECT COALESCE(jsonb_agg(row_to_json(v)), '[]'::jsonb) AS rows
    FROM (
      SELECT
        (array_agg(fs.venue_name ORDER BY (fs.venue_name ~ '[A-Z]') DESC, fs.event_at DESC))[1] AS venue_name,
        COUNT(DISTINCT fs.session_id)::integer AS visits,
        ROUND(SUM(fs.spent), 2) AS total_spent,
        ROUND(SUM(fs.spent) / GREATEST(1, COUNT(DISTINCT fs.session_id)), 2) AS avg_spent,
        COALESCE(vo.overhead_pct, 0) AS overhead_pct
      FROM filtered_spend fs
      LEFT JOIN venue_overhead vo ON vo.venue_key = fs.venue_key
      GROUP BY fs.venue_key, vo.overhead_pct
      ORDER BY total_spent DESC
      LIMIT 6
    ) v
  ),
  top_companions AS (
    SELECT COALESCE(jsonb_agg(row_to_json(cp)), '[]'::jsonb) AS rows
    FROM (
      SELECT
        COALESCE(public.get_profile_display_name(m.user_id), m.name) AS name,
        m.user_id,
        COUNT(DISTINCT m.session_id)::integer AS shared_bills
      FROM my_sessions ms
      JOIN public.members m ON m.session_id = ms.id
      WHERE (m.user_id IS NULL OR m.user_id <> v_uid)
        AND trim(COALESCE(m.name, '')) <> ''
      GROUP BY COALESCE(m.user_id::text, 'guest:' || lower(trim(m.name))),
               COALESCE(public.get_profile_display_name(m.user_id), m.name),
               m.user_id
      ORDER BY shared_bills DESC, name ASC
      LIMIT 5
    ) cp
  ),
  debtors AS (
    SELECT COALESCE(jsonb_agg(row_to_json(d)), '[]'::jsonb) AS rows
    FROM (
      SELECT debtor_name, ROUND(total_owed, 2) AS total_owed
      FROM public.global_ledger
      WHERE creditor_id = v_uid
      ORDER BY total_owed DESC
      LIMIT 5
    ) d
  ),
  totals AS (
    SELECT
      ROUND(COALESCE(SUM(spent), 0), 2) AS total_spend,
      COUNT(DISTINCT session_id)::integer AS bill_count
    FROM filtered_spend
  ),
  audit AS (
    SELECT
      ROUND(COALESCE(SUM(CASE WHEN NOT is_liquor_or_sin THEN my_eff_base ELSE 0 END), 0), 2) AS food_base,
      ROUND(COALESCE(SUM(CASE WHEN is_liquor_or_sin THEN my_eff_base ELSE 0 END), 0), 2) AS liquor_high_tax_base,
      ROUND(COALESCE(SUM(my_sc + my_tax), 0), 2) AS taxes_and_sc
    FROM taxed_shares
  ),
  savings AS (
    SELECT
      ROUND(COALESCE(SUM(my_item_disc), 0), 2) AS item_discounts,
      ROUND(COALESCE(SUM(my_pre_tax_disc), 0), 2) AS pre_tax_discounts,
      ROUND(COALESCE(SUM(my_post_tax_disc), 0), 2) AS post_tax_discounts,
      ROUND(COALESCE(SUM(my_item_disc + my_pre_tax_disc + my_post_tax_disc), 0), 2) AS total_saved
    FROM taxed_shares
  ),
  rhythm AS (
    SELECT
      ROUND(COALESCE(SUM(CASE WHEN EXTRACT(ISODOW FROM event_at) IN (6, 7) THEN spent ELSE 0 END), 0), 2) AS weekend_spend,
      ROUND(COALESCE(SUM(CASE WHEN EXTRACT(ISODOW FROM event_at) NOT IN (6, 7) THEN spent ELSE 0 END), 0), 2) AS weekday_spend,
      COUNT(DISTINCT CASE WHEN EXTRACT(ISODOW FROM event_at) IN (6, 7) THEN session_id END)::integer AS weekend_count,
      COUNT(DISTINCT CASE WHEN EXTRACT(ISODOW FROM event_at) NOT IN (6, 7) THEN session_id END)::integer AS weekday_count,
      ROUND(COALESCE(SUM(CASE WHEN trip_id IS NULL THEN spent ELSE 0 END), 0), 2) AS bills_spend,
      ROUND(COALESCE(SUM(CASE WHEN trip_id IS NOT NULL AND grouping_mode = 'continuous' THEN spent ELSE 0 END), 0), 2) AS hangouts_spend,
      ROUND(COALESCE(SUM(CASE WHEN trip_id IS NOT NULL AND grouping_mode = 'by_day' THEN spent ELSE 0 END), 0), 2) AS vacations_spend
    FROM filtered_spend
  )
  SELECT jsonb_build_object(
    'total_spend', (SELECT total_spend FROM totals),
    'bill_count', (SELECT bill_count FROM totals),
    'avg_per_bill', ROUND(
      CASE WHEN (SELECT bill_count FROM totals) > 0
        THEN (SELECT total_spend FROM totals) / (SELECT bill_count FROM totals)
        ELSE 0
      END, 2
    ),
    'sessions_hosted', (SELECT COUNT(*)::integer FROM my_sessions WHERE host_id = v_uid),
    'hangouts_count', (
      SELECT COUNT(*)::integer FROM public.trips t
      WHERE t.grouping_mode = 'continuous'
        AND public.is_trip_participant(t.id)
        AND (v_cutoff IS NULL OR t.created_at >= v_cutoff)
    ),
    'vacations_count', (
      SELECT COUNT(*)::integer FROM public.trips t
      WHERE t.grouping_mode = 'by_day'
        AND public.is_trip_participant(t.id)
        AND (v_cutoff IS NULL OR t.created_at >= v_cutoff)
    ),
    'category_audit', (SELECT row_to_json(audit) FROM audit),
    'savings_summary', (SELECT row_to_json(savings) FROM savings),
    'spending_rhythm', (SELECT row_to_json(rhythm) FROM rhythm),
    'monthly_trend', COALESCE((SELECT rows FROM monthly_agg), '[]'::jsonb),
    'top_venues', (SELECT rows FROM top_venues),
    'top_companions', (SELECT rows FROM top_companions),
    'top_debtors', (SELECT rows FROM debtors)
  )
  INTO v_result;

  RETURN v_result;
END;
$$;

-- 8. Cloud-Synced Saved Squads Table with Owner-Only RLS (AUD-43)
CREATE TABLE IF NOT EXISTS public.saved_squads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 60),
  members jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(members) = 'array'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_saved_squads_user_created
  ON public.saved_squads (user_id, created_at DESC);

ALTER TABLE public.saved_squads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Saved squads owner select" ON public.saved_squads;
CREATE POLICY "Saved squads owner select"
  ON public.saved_squads FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Saved squads owner insert" ON public.saved_squads;
CREATE POLICY "Saved squads owner insert"
  ON public.saved_squads FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Saved squads owner update" ON public.saved_squads;
CREATE POLICY "Saved squads owner update"
  ON public.saved_squads FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Saved squads owner delete" ON public.saved_squads;
CREATE POLICY "Saved squads owner delete"
  ON public.saved_squads FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

REVOKE ALL ON TABLE public.saved_squads FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.saved_squads TO authenticated;
GRANT ALL ON TABLE public.saved_squads TO service_role;

-- 9. Strict Least-Privilege Function Grants
REVOKE ALL ON FUNCTION public.rotate_invite_token() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rotate_invite_token() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.connect_via_invite_qr(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.connect_via_invite_qr(uuid, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.toggle_item_claim(text, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.toggle_item_claim(text, uuid, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_social_graph() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_social_graph() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_personal_insights(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_personal_insights(integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.join_session_with_pin(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_session_with_pin(text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.join_trip_with_pin(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_trip_with_pin(text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.prune_stale_data() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_stale_data() TO service_role;