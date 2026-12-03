-- ============================================================================
-- Stage 7E: Privacy-First Mini Social Network (@username, Two-Way Requests,
-- Shared Activity Feed) + Upgraded Free/Pro Personal Insights RPC
-- ============================================================================

-- 1. Unique @username Handle on public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS username text;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_username_format;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_username_format
  CHECK (username IS NULL OR username ~ '^[a-z0-9_.]{3,24}$');

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username_lower
  ON public.profiles (lower(username))
  WHERE username IS NOT NULL;

-- Backfill clean handles for existing non-guest profiles that lack one
DO $$
DECLARE
  rec record;
  v_base text;
  v_candidate text;
BEGIN
  FOR rec IN
    SELECT id, name, email
    FROM public.profiles
    WHERE username IS NULL
      AND COALESCE(name, '') !~* '^Guest\s+[0-9a-f]{5}$'
  LOOP
    v_base := regexp_replace(
      lower(COALESCE(NULLIF(split_part(COALESCE(rec.email, ''), '@', 1), ''), rec.name, 'user')),
      '[^a-z0-9_.]',
      '',
      'g'
    );
    v_base := left(CASE WHEN length(v_base) < 3 THEN 'user_' || v_base ELSE v_base END, 18);
    v_candidate := v_base;
    IF EXISTS (SELECT 1 FROM public.profiles WHERE lower(username) = lower(v_candidate)) THEN
      v_candidate := left(v_base, 18) || '_' || substr(replace(rec.id::text, '-', ''), 1, 4);
    END IF;
    UPDATE public.profiles SET username = v_candidate WHERE id = rec.id;
  END LOOP;
END $$;

-- Update signup trigger to suggest a unique default handle for non-anonymous users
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

  INSERT INTO public.profiles (id, name, avatar_url, email, username)
  VALUES (
    NEW.id,
    v_name,
    NEW.raw_user_meta_data->>'avatar_url',
    NEW.email,
    v_handle
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        username = COALESCE(public.profiles.username, EXCLUDED.username);
  RETURN NEW;
END;
$$;

-- Live handle availability check (ignores caller's own current handle)
CREATE OR REPLACE FUNCTION public.check_username_available(p_username text)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_clean text := lower(ltrim(trim(COALESCE(p_username, '')), '@'));
BEGIN
  IF auth.uid() IS NULL OR v_clean !~ '^[a-z0-9_.]{3,24}$' THEN
    RETURN false;
  END IF;
  RETURN NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE lower(p.username) = v_clean
      AND p.id <> auth.uid()
  );
END;
$$;

-- 2. Upgrade public.connections to Two-Way Friend Requests
-- Existing rows default to 'accepted'; new inserts default to 'pending'
ALTER TABLE public.connections
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'accepted',
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.connections
  ALTER COLUMN status SET DEFAULT 'pending';

ALTER TABLE public.connections
  DROP CONSTRAINT IF EXISTS connections_status_check;
ALTER TABLE public.connections
  ADD CONSTRAINT connections_status_check CHECK (status IN ('pending', 'accepted'));

ALTER TABLE public.connections
  DROP CONSTRAINT IF EXISTS connections_no_self;
ALTER TABLE public.connections
  ADD CONSTRAINT connections_no_self CHECK (user_id <> friend_id);

DROP POLICY IF EXISTS "Create connections" ON public.connections;
DROP POLICY IF EXISTS "Create pending friend requests" ON public.connections;
CREATE POLICY "Create pending friend requests"
  ON public.connections
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id AND status = 'pending');

DROP POLICY IF EXISTS "Recipient accepts friend request" ON public.connections;
CREATE POLICY "Recipient accepts friend request"
  ON public.connections
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = friend_id AND status = 'pending')
  WITH CHECK (auth.uid() = friend_id AND status = 'accepted');

-- 3. Tighten get_related_profiles so UPI IDs are NEVER exposed to pending strangers
CREATE OR REPLACE FUNCTION public.get_related_profiles(p_user_ids uuid[])
RETURNS TABLE(id uuid, name text, avatar_url text, upi_id text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR p_user_ids IS NULL OR array_length(p_user_ids, 1) IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT p.id, p.name, p.avatar_url, p.upi_id
  FROM public.profiles p
  WHERE p.id = ANY(p_user_ids)
    AND (
      p.id = v_uid
      OR EXISTS (
        SELECT 1 FROM public.connections c
        WHERE c.status = 'accepted'
          AND ((c.user_id = v_uid AND c.friend_id = p.id) OR (c.friend_id = v_uid AND c.user_id = p.id))
      )
      OR EXISTS (
        SELECT 1
        FROM public.session_participants sp1
        JOIN public.session_participants sp2 ON sp1.session_id = sp2.session_id
        WHERE sp1.user_id = v_uid AND sp2.user_id = p.id
      )
      OR EXISTS (
        SELECT 1
        FROM public.trip_participants tp1
        JOIN public.trip_participants tp2 ON tp1.trip_id = tp2.trip_id
        WHERE tp1.user_id = v_uid AND tp2.user_id = p.id
      )
      OR EXISTS (
        SELECT 1 FROM public.ledger l
        WHERE (l.creditor_id = v_uid AND l.debtor_id = p.id)
           OR (l.debtor_id = v_uid AND l.creditor_id = p.id)
      )
    );
END;
$$;

-- 4. Lock down global name scraping: exact @username or exact 8-char friend code only (max 1 row)
CREATE OR REPLACE FUNCTION public.search_public_profiles(p_query text)
RETURNS TABLE(id uuid, name text, avatar_url text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_clean text := lower(ltrim(trim(COALESCE(p_query, '')), '@'));
BEGIN
  IF auth.uid() IS NULL OR length(v_clean) < 3 THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT p.id, p.name, p.avatar_url
  FROM public.profiles p
  WHERE p.id <> auth.uid()
    AND (
      lower(COALESCE(p.username, '')) = v_clean
      OR (length(v_clean) = 8 AND lower(split_part(p.id::text, '-', 1)) = v_clean)
    )
  LIMIT 1;
END;
$$;

CREATE OR REPLACE FUNCTION public.lookup_user_by_handle(p_handle text)
RETURNS TABLE(
  id uuid,
  name text,
  username text,
  avatar_url text,
  relation_status text
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clean text := lower(ltrim(trim(COALESCE(p_handle, '')), '@'));
BEGIN
  IF v_uid IS NULL OR length(v_clean) < 3 THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    p.name,
    p.username,
    p.avatar_url,
    COALESCE(
      (
        SELECT CASE
          WHEN c.status = 'accepted' THEN 'accepted'
          WHEN c.user_id = v_uid THEN 'outgoing'
          ELSE 'incoming'
        END
        FROM public.connections c
        WHERE (c.user_id = v_uid AND c.friend_id = p.id)
           OR (c.friend_id = v_uid AND c.user_id = p.id)
        LIMIT 1
      ),
      'none'
    ) AS relation_status
  FROM public.profiles p
  WHERE p.id <> v_uid
    AND (
      lower(COALESCE(p.username, '')) = v_clean
      OR (length(v_clean) = 8 AND lower(split_part(p.id::text, '-', 1)) = v_clean)
    )
  LIMIT 1;
END;
$$;

-- 5. Friend Request & Direct QR Connect RPCs
CREATE OR REPLACE FUNCTION public.send_friend_request(p_target_user_id uuid)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_existing record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in required.';
  END IF;
  IF p_target_user_id IS NULL OR p_target_user_id = v_uid THEN
    RAISE EXCEPTION 'Cannot send a friend request to yourself.';
  END IF;

  SELECT * INTO v_existing
  FROM public.connections c
  WHERE (c.user_id = v_uid AND c.friend_id = p_target_user_id)
     OR (c.user_id = p_target_user_id AND c.friend_id = v_uid)
  LIMIT 1;

  IF FOUND THEN
    IF v_existing.status = 'accepted' THEN
      RETURN 'already_friends';
    ELSIF v_existing.user_id = p_target_user_id THEN
      UPDATE public.connections
      SET status = 'accepted', updated_at = now()
      WHERE user_id = p_target_user_id AND friend_id = v_uid;
      RETURN 'accepted';
    ELSE
      RETURN 'already_pending';
    END IF;
  END IF;

  INSERT INTO public.connections (user_id, friend_id, status, updated_at)
  VALUES (v_uid, p_target_user_id, 'pending', now());
  RETURN 'sent';
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_friend_request(p_requester_id uuid, p_accept boolean)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in required.';
  END IF;

  IF p_accept THEN
    UPDATE public.connections
    SET status = 'accepted', updated_at = now()
    WHERE user_id = p_requester_id
      AND friend_id = v_uid
      AND status = 'pending';
    IF NOT FOUND THEN
      RETURN 'not_found';
    END IF;
    RETURN 'accepted';
  ELSE
    DELETE FROM public.connections
    WHERE user_id = p_requester_id
      AND friend_id = v_uid
      AND status = 'pending';
    RETURN 'declined';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_friend_request(p_target_user_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in required.';
  END IF;
  DELETE FROM public.connections
  WHERE user_id = auth.uid()
    AND friend_id = p_target_user_id
    AND status = 'pending';
END;
$$;

-- Mutual instant connect when scanning an explicit Friend QR or Invite Link
CREATE OR REPLACE FUNCTION public.connect_via_invite_qr(p_friend_id uuid)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_existing record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in required.';
  END IF;
  IF p_friend_id IS NULL OR p_friend_id = v_uid THEN
    RAISE EXCEPTION 'Invalid friend QR.';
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

-- 6. Single-Roundtrip Social Graph + Shared Activity Feed RPC
CREATE OR REPLACE FUNCTION public.get_social_graph()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_friends jsonb;
  v_incoming jsonb;
  v_outgoing jsonb;
  v_activity jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'friends', '[]'::jsonb,
      'incoming_requests', '[]'::jsonb,
      'outgoing_requests', '[]'::jsonb,
      'recent_activity', '[]'::jsonb
    );
  END IF;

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
    'friends', v_friends,
    'incoming_requests', v_incoming,
    'outgoing_requests', v_outgoing,
    'recent_activity', v_activity
  );
END;
$$;

-- 7. Fraction/Decimal Claim Parser + Full Personal Insights RPC (Free + Pro)
CREATE OR REPLACE FUNCTION public.parse_claim_qty(p_val text)
RETURNS numeric
LANGUAGE plpgsql IMMUTABLE STRICT SET search_path TO 'public' AS $$
DECLARE
  v_clean text := trim(p_val);
  v_parts text[];
  v_num numeric;
  v_den numeric;
BEGIN
  IF v_clean = '' THEN RETURN 0; END IF;
  IF v_clean ~ '^[0-9]+(\.[0-9]+)?$' THEN
    RETURN GREATEST(0, v_clean::numeric);
  ELSIF v_clean ~ '^[0-9]+(\.[0-9]+)?\s*/\s*[0-9]+(\.[0-9]+)?$' THEN
    v_parts := regexp_split_to_array(v_clean, '\s*/\s*');
    v_num := v_parts[1]::numeric;
    v_den := v_parts[2]::numeric;
    IF v_den > 0 THEN
      RETURN GREATEST(0, v_num / v_den);
    END IF;
  END IF;
  RETURN 0;
EXCEPTION WHEN OTHERS THEN
  RETURN 0;
END;
$$;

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

  WITH spend_rows AS (
    SELECT
      s.id AS session_id,
      COALESCE(NULLIF(trim(s.venue_name), ''), NULLIF(trim(s.name), ''), 'Dining bill') AS venue_name,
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
      COALESCE(s.expense_at, s.created_at) AS event_at,
      s.trip_id,
      t.grouping_mode,
      GREATEST(
        0::numeric,
        m.paid_amount - COALESCE(
          (SELECT SUM(l2.amount) FROM public.ledger l2 WHERE l2.session_id = s.id AND l2.creditor_id = m.user_id),
          0::numeric
        )
      ) AS spent
    FROM public.members m
    JOIN public.sessions s ON m.session_id = s.id
    LEFT JOIN public.trips t ON t.id = s.trip_id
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
  -- Per-item calculations across BOTH hosted and joined bills using user's exact claimed share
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
  my_item_shares AS (
    SELECT
      ms.id AS session_id,
      ms.venue_name,
      CASE
        WHEN EXISTS (
          SELECT 1 FROM public.members m2
          JOIN public.claims c2 ON c2.member_id = m2.id
          WHERE m2.session_id = ms.id AND m2.user_id = v_uid AND public.parse_claim_qty(c2.value) > 0
        ) THEN
          LEAST(1::numeric, COALESCE((
            SELECT public.parse_claim_qty(c.value) / NULLIF(i.qty, 0)
            FROM public.members m
            JOIN public.claims c ON c.member_id = m.id AND c.item_id = i.id
            WHERE m.session_id = ms.id AND m.user_id = v_uid
            LIMIT 1
          ), 0::numeric))
        WHEN ms.host_id = v_uid THEN
          1::numeric / GREATEST(1, (SELECT COUNT(*) FROM public.members mc WHERE mc.session_id = ms.id))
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
  ),
  computed_shares AS (
    SELECT
      session_id,
      venue_name,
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
  taxed_shares AS (
    SELECT
      session_id,
      venue_name,
      is_liquor_or_sin,
      my_eff_base,
      my_item_disc,
      my_pre_tax_disc,
      (my_eff_base * sc_rate) AS my_sc,
      (
        (my_eff_base * (tax_rate / 100.0)) +
        CASE WHEN sc_tax_mode = 'inherit' THEN (my_eff_base * sc_rate * (tax_rate / 100.0)) ELSE 0 END
      ) AS my_tax,
      CASE
        WHEN post_tax_discount_type <> 'none' AND post_tax_discount_value > 0 AND session_raw_base > 0 THEN
          CASE
            WHEN post_tax_discount_type = 'percentage'
              THEN (my_eff_base * (1 + sc_rate) * (1 + tax_rate / 100.0)) * (post_tax_discount_value / 100.0)
            ELSE post_tax_discount_value * (my_raw_base / session_raw_base)
          END
        WHEN discount_mode = 'post-tax' AND discount_type <> 'none' AND discount_value > 0 AND session_raw_base > 0 THEN
          CASE
            WHEN discount_type = 'percentage'
              THEN (my_eff_base * (1 + sc_rate) * (1 + tax_rate / 100.0)) * (discount_value / 100.0)
            ELSE discount_value * (my_raw_base / session_raw_base)
          END
        ELSE 0
      END AS my_post_tax_disc
    FROM computed_shares
  ),
  venue_overhead AS (
    SELECT
      venue_name,
      ROUND(
        CASE WHEN SUM(my_eff_base) > 0
          THEN (SUM(my_sc + my_tax) / SUM(my_eff_base)) * 100.0
          ELSE 0
        END,
        1
      ) AS overhead_pct
    FROM taxed_shares
    GROUP BY venue_name
  ),
  months_grid AS (
    SELECT generate_series(
      date_trunc('month', now()) - INTERVAL '5 months',
      date_trunc('month', now()),
      INTERVAL '1 month'
    ) AS month_start
  ),
  monthly_agg AS (
    SELECT jsonb_agg(
      jsonb_build_object(
        'month_key', to_char(mg.month_start, 'YYYY-MM'),
        'month_label', to_char(mg.month_start, 'Mon'),
        'total', ROUND(COALESCE((
          SELECT SUM(sr.spent)
          FROM spend_rows sr
          WHERE sr.spent > 0 AND date_trunc('month', sr.event_at) = mg.month_start
        ), 0), 2),
        'count', COALESCE((
          SELECT COUNT(DISTINCT sr.session_id)
          FROM spend_rows sr
          WHERE sr.spent > 0 AND date_trunc('month', sr.event_at) = mg.month_start
        ), 0)
      )
      ORDER BY mg.month_start ASC
    ) AS rows
    FROM months_grid mg
  ),
  top_venues AS (
    SELECT COALESCE(jsonb_agg(row_to_json(v)), '[]'::jsonb) AS rows
    FROM (
      SELECT
        fs.venue_name,
        COUNT(DISTINCT fs.session_id)::integer AS visits,
        ROUND(SUM(fs.spent), 2) AS total_spent,
        ROUND(SUM(fs.spent) / GREATEST(1, COUNT(DISTINCT fs.session_id)), 2) AS avg_spent,
        COALESCE(vo.overhead_pct, 0) AS overhead_pct
      FROM filtered_spend fs
      LEFT JOIN venue_overhead vo ON vo.venue_name = fs.venue_name
      GROUP BY fs.venue_name, vo.overhead_pct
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

-- 8. Least-Privilege Function Grants (Revoke PUBLIC & anon)
REVOKE ALL ON FUNCTION public.check_username_available(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_username_available(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.lookup_user_by_handle(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lookup_user_by_handle(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.send_friend_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_friend_request(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.respond_friend_request(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_friend_request(uuid, boolean) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.cancel_friend_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_friend_request(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.connect_via_invite_qr(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.connect_via_invite_qr(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_social_graph() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_social_graph() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.parse_claim_qty(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.parse_claim_qty(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_personal_insights(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_personal_insights(integer) TO authenticated, service_role;