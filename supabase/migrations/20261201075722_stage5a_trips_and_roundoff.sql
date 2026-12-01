-- ============================================================================
-- Stage 5A: First-Class Shared Trips, Midnight-Safe Outings, Multi-Payer Quick
-- Expenses, POS Round-Off Override, and Residual Venue Grant Hardening
-- ============================================================================

-- 1. Core Trips Tables
CREATE TABLE IF NOT EXISTS public.trips (
  id text PRIMARY KEY,
  name text NOT NULL,
  grouping_mode text NOT NULL DEFAULT 'by_day'
    CHECK (grouping_mode IN ('by_day', 'continuous')),
  host_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'settled', 'archived')),
  start_date date,
  end_date date,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE ONLY public.trips REPLICA IDENTITY FULL;

CREATE TABLE IF NOT EXISTS public.trip_secrets (
  trip_id text PRIMARY KEY REFERENCES public.trips(id) ON DELETE CASCADE,
  pin text NOT NULL
);

CREATE TABLE IF NOT EXISTS public.trip_participants (
  trip_id text NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member'
    CHECK (role IN ('host', 'member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (trip_id, user_id)
);

ALTER TABLE ONLY public.trip_participants REPLICA IDENTITY FULL;

CREATE TABLE IF NOT EXISTS public.trip_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id text NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  name text NOT NULL,
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE ONLY public.trip_members REPLICA IDENTITY FULL;

-- 2. Extend public.sessions (Unified Ledger + POS Round-Off Override)
ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS round_off_override numeric,
  ADD COLUMN IF NOT EXISTS trip_id text REFERENCES public.trips(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS session_kind text NOT NULL DEFAULT 'bill',
  ADD COLUMN IF NOT EXISTS expense_category text,
  ADD COLUMN IF NOT EXISTS expense_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'sessions_session_kind_check'
      AND conrelid = 'public.sessions'::regclass
  ) THEN
    ALTER TABLE public.sessions
      ADD CONSTRAINT sessions_session_kind_check
      CHECK (session_kind IN ('bill', 'quick'));
  END IF;
END $$;

-- Indexes & Redundant Index Cleanup
CREATE INDEX IF NOT EXISTS idx_sessions_trip_id
  ON public.sessions (trip_id) WHERE trip_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_trip_participants_user_id
  ON public.trip_participants (user_id);
CREATE INDEX IF NOT EXISTS idx_trip_members_trip_id
  ON public.trip_members (trip_id);
CREATE INDEX IF NOT EXISTS idx_trips_host_created
  ON public.trips (host_id, created_at DESC);
DROP INDEX IF EXISTS public.idx_sessions_host_id;

-- 3. Non-Recursive Trip RLS Helper Predicates
CREATE OR REPLACE FUNCTION public.is_trip_host(p_trip_id text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.trips t
    WHERE t.id = p_trip_id AND t.host_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_trip_participant(p_trip_id text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (
      SELECT 1 FROM public.trips t
      WHERE t.id = p_trip_id AND t.host_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.trip_participants tp
      WHERE tp.trip_id = p_trip_id AND tp.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.trip_members tm
      WHERE tm.trip_id = p_trip_id AND tm.user_id = auth.uid()
    )
  );
$$;

-- Extend is_session_participant so Trip participants automatically access child sessions
CREATE OR REPLACE FUNCTION public.is_session_participant(p_session_id text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (
      SELECT 1 FROM public.sessions s
      WHERE s.id = p_session_id
        AND (
          s.host_id = auth.uid()
          OR (s.trip_id IS NOT NULL AND public.is_trip_participant(s.trip_id))
        )
    )
    OR EXISTS (
      SELECT 1 FROM public.session_participants sp
      WHERE sp.session_id = p_session_id AND sp.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.members m
      WHERE m.session_id = p_session_id AND m.user_id = auth.uid()
    )
  );
$$;

-- Extend get_related_profiles so Trip crew members can resolve each other's UPI IDs
CREATE OR REPLACE FUNCTION public.get_related_profiles(p_user_ids uuid[])
RETURNS TABLE(id uuid, name text, avatar_url text, upi_id text)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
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
        WHERE (c.user_id = v_uid AND c.friend_id = p.id)
           OR (c.friend_id = v_uid AND c.user_id = p.id)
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

-- 4. Enrollment Triggers for Trips
CREATE OR REPLACE FUNCTION public.enroll_trip_host()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.host_id IS NOT NULL THEN
    INSERT INTO public.trip_participants (trip_id, user_id, role)
    VALUES (NEW.id, NEW.host_id, 'host')
    ON CONFLICT (trip_id, user_id) DO UPDATE SET role = 'host';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.enroll_linked_trip_member()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.user_id IS NOT NULL THEN
    INSERT INTO public.trip_participants (trip_id, user_id, role)
    VALUES (NEW.trip_id, NEW.user_id, 'member')
    ON CONFLICT (trip_id, user_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_enroll_trip_host ON public.trips;
CREATE TRIGGER trigger_enroll_trip_host
  AFTER INSERT ON public.trips
  FOR EACH ROW EXECUTE FUNCTION public.enroll_trip_host();

DROP TRIGGER IF EXISTS trigger_enroll_linked_trip_member ON public.trip_members;
CREATE TRIGGER trigger_enroll_linked_trip_member
  AFTER INSERT OR UPDATE OF user_id ON public.trip_members
  FOR EACH ROW EXECUTE FUNCTION public.enroll_linked_trip_member();

-- 5. Enable RLS & Define Policies on Trip Tables
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Trips Select" ON public.trips;
CREATE POLICY "Trips Select" ON public.trips
  FOR SELECT TO authenticated USING (public.is_trip_participant(id));

DROP POLICY IF EXISTS "Trips Insert" ON public.trips;
CREATE POLICY "Trips Insert" ON public.trips
  FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL AND host_id = auth.uid());

DROP POLICY IF EXISTS "Trips Update Host Only" ON public.trips;
CREATE POLICY "Trips Update Host Only" ON public.trips
  FOR UPDATE TO authenticated USING (host_id = auth.uid()) WITH CHECK (host_id = auth.uid());

DROP POLICY IF EXISTS "Trips Delete Host Only" ON public.trips;
CREATE POLICY "Trips Delete Host Only" ON public.trips
  FOR DELETE TO authenticated USING (host_id = auth.uid());

DROP POLICY IF EXISTS "Host reads own trip pin" ON public.trip_secrets;
CREATE POLICY "Host reads own trip pin" ON public.trip_secrets
  FOR SELECT TO authenticated USING (public.is_trip_host(trip_id));

DROP POLICY IF EXISTS "Host writes own trip pin" ON public.trip_secrets;
CREATE POLICY "Host writes own trip pin" ON public.trip_secrets
  FOR INSERT TO authenticated WITH CHECK (public.is_trip_host(trip_id));

DROP POLICY IF EXISTS "Host updates own trip pin" ON public.trip_secrets;
CREATE POLICY "Host updates own trip pin" ON public.trip_secrets
  FOR UPDATE TO authenticated
  USING (public.is_trip_host(trip_id)) WITH CHECK (public.is_trip_host(trip_id));

DROP POLICY IF EXISTS "Participants view trip roster" ON public.trip_participants;
CREATE POLICY "Participants view trip roster" ON public.trip_participants
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_trip_participant(trip_id));

DROP POLICY IF EXISTS "Host manages trip participants" ON public.trip_participants;
CREATE POLICY "Host manages trip participants" ON public.trip_participants
  FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR public.is_trip_host(trip_id));

DROP POLICY IF EXISTS "Trip Members Select" ON public.trip_members;
CREATE POLICY "Trip Members Select" ON public.trip_members
  FOR SELECT TO authenticated USING (public.is_trip_participant(trip_id));

DROP POLICY IF EXISTS "Trip Members Mutate" ON public.trip_members;
CREATE POLICY "Trip Members Mutate" ON public.trip_members
  FOR ALL TO authenticated
  USING (public.is_trip_host(trip_id)) WITH CHECK (public.is_trip_host(trip_id));

-- 6. Update create_session_room to support optional p_trip_id (drop 3-arg signature to prevent overload ambiguity)
DROP FUNCTION IF EXISTS public.create_session_room(text, text, text);

CREATE OR REPLACE FUNCTION public.create_session_room(
  p_id text,
  p_pin text,
  p_name text DEFAULT NULL::text,
  p_trip_id text DEFAULT NULL::text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_host_name text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to create a session.';
  END IF;

  IF p_trip_id IS NOT NULL AND NOT public.is_trip_participant(p_trip_id) THEN
    RAISE EXCEPTION 'You must be a participant of this trip to add a venue bill.';
  END IF;

  INSERT INTO public.sessions (id, name, status, host_id, discount_mode, trip_id, session_kind, expense_at)
  VALUES (
    p_id,
    NULLIF(trim(COALESCE(p_name, '')), ''),
    'draft',
    v_uid,
    'pre-tax',
    p_trip_id,
    'bill',
    now()
  )
  ON CONFLICT (id) DO NOTHING;

  IF NOT EXISTS (SELECT 1 FROM public.sessions WHERE id = p_id AND host_id = v_uid) THEN
    RAISE EXCEPTION 'Session already exists and is owned by another host.';
  END IF;

  INSERT INTO public.session_secrets (session_id, pin)
  VALUES (p_id, COALESCE(NULLIF(trim(p_pin), ''), '0000'))
  ON CONFLICT (session_id) DO NOTHING;

  INSERT INTO public.session_participants (session_id, user_id, role)
  VALUES (p_id, v_uid, 'host')
  ON CONFLICT (session_id, user_id) DO NOTHING;

  -- If created inside a Trip, pre-populate the trip's persistent crew roster; otherwise add host
  IF p_trip_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.trip_members WHERE trip_id = p_trip_id) THEN
    INSERT INTO public.members (session_id, name, user_id, paid_amount)
    SELECT p_id, tm.name, tm.user_id, 0
    FROM public.trip_members tm
    WHERE tm.trip_id = p_trip_id
      AND NOT EXISTS (
        SELECT 1 FROM public.members m
        WHERE m.session_id = p_id
          AND (
            (tm.user_id IS NOT NULL AND m.user_id = tm.user_id)
            OR lower(trim(m.name)) = lower(trim(tm.name))
          )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.members WHERE session_id = p_id AND user_id = v_uid) THEN
    SELECT COALESCE(NULLIF(split_part(trim(p.name), ' ', 1), ''), 'Host')
    INTO v_host_name
    FROM public.profiles p
    WHERE p.id = v_uid;

    INSERT INTO public.members (session_id, name, user_id, paid_amount)
    VALUES (p_id, COALESCE(v_host_name, 'Host'), v_uid, 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.tax_presets WHERE session_id = p_id) THEN
    INSERT INTO public.tax_presets (session_id, name, rate, split) VALUES
      (p_id, 'Food GST', 5, true),
      (p_id, 'Alcohol VAT', 6, false),
      (p_id, 'Exempt', 0, false);
  END IF;
END;
$$;

-- 7. Stage 5A Atomic Trip RPCs

CREATE OR REPLACE FUNCTION public.create_trip_workspace(
  p_id text,
  p_pin text,
  p_name text,
  p_grouping_mode text DEFAULT 'by_day'::text,
  p_start_date date DEFAULT NULL::date,
  p_end_date date DEFAULT NULL::date,
  p_members jsonb DEFAULT '[]'::jsonb
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_host_name text;
  v_mode text := CASE WHEN p_grouping_mode = 'continuous' THEN 'continuous' ELSE 'by_day' END;
  v_entry jsonb;
  v_m_name text;
  v_m_uid uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to create a trip.';
  END IF;
  IF NULLIF(trim(COALESCE(p_name, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Trip name is required.';
  END IF;

  INSERT INTO public.trips (id, name, grouping_mode, host_id, status, start_date, end_date)
  VALUES (p_id, trim(p_name), v_mode, v_uid, 'active', p_start_date, p_end_date);

  INSERT INTO public.trip_secrets (trip_id, pin)
  VALUES (p_id, COALESCE(NULLIF(trim(p_pin), ''), '0000'))
  ON CONFLICT (trip_id) DO NOTHING;

  INSERT INTO public.trip_participants (trip_id, user_id, role)
  VALUES (p_id, v_uid, 'host')
  ON CONFLICT (trip_id, user_id) DO UPDATE SET role = 'host';

  -- Always include host as first crew member
  SELECT COALESCE(NULLIF(split_part(trim(p.name), ' ', 1), ''), 'Host')
  INTO v_host_name
  FROM public.profiles p
  WHERE p.id = v_uid;

  INSERT INTO public.trip_members (trip_id, name, user_id)
  VALUES (p_id, COALESCE(v_host_name, 'Host'), v_uid);

  IF p_members IS NOT NULL AND jsonb_typeof(p_members) = 'array' THEN
    FOR v_entry IN SELECT * FROM jsonb_array_elements(p_members)
    LOOP
      v_m_name := trim(COALESCE(v_entry->>'name', ''));
      v_m_uid := NULLIF(trim(COALESCE(v_entry->>'user_id', '')), '')::uuid;
      IF v_m_name = '' THEN CONTINUE; END IF;
      IF v_m_uid = v_uid THEN CONTINUE; END IF;
      IF EXISTS (
        SELECT 1 FROM public.trip_members tm
        WHERE tm.trip_id = p_id
          AND (
            (v_m_uid IS NOT NULL AND tm.user_id = v_m_uid)
            OR lower(trim(tm.name)) = lower(v_m_name)
          )
      ) THEN
        CONTINUE;
      END IF;
      INSERT INTO public.trip_members (trip_id, name, user_id)
      VALUES (p_id, v_m_name, v_m_uid);
    END LOOP;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.join_trip_with_pin(
  p_trip_id text,
  p_pin text DEFAULT NULL::text
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_valid boolean;
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  IF public.is_trip_participant(p_trip_id) THEN
    RETURN true;
  END IF;

  IF p_pin IS NULL OR trim(p_pin) = '' THEN
    RETURN false;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.trip_secrets ts
    WHERE ts.trip_id = p_trip_id AND ts.pin = trim(p_pin)
  ) INTO v_valid;

  IF v_valid THEN
    INSERT INTO public.trip_participants (trip_id, user_id, role)
    VALUES (p_trip_id, v_uid, 'member')
    ON CONFLICT (trip_id, user_id) DO NOTHING;
  END IF;

  RETURN v_valid;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_trip_host_pin(p_trip_id text)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT ts.pin
  FROM public.trip_secrets ts
  JOIN public.trips t ON t.id = ts.trip_id
  WHERE ts.trip_id = p_trip_id
    AND t.host_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.add_trip_quick_expense(
  p_trip_id text,
  p_session_id text,
  p_title text,
  p_category text DEFAULT 'other'::text,
  p_expense_at timestamptz DEFAULT now(),
  p_payers jsonb DEFAULT '[]'::jsonb,
  p_shares jsonb DEFAULT '[]'::jsonb
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_total_paid numeric := 0;
  v_total_shares numeric := 0;
  v_debtor record;
  v_creditor record;
  v_transfer numeric;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;
  IF NOT public.is_trip_participant(p_trip_id) THEN
    RAISE EXCEPTION 'You must be a participant of this trip to add expenses.';
  END IF;
  IF NULLIF(trim(COALESCE(p_title, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Expense title is required.';
  END IF;
  IF p_payers IS NULL OR jsonb_typeof(p_payers) <> 'array' OR jsonb_array_length(p_payers) = 0 THEN
    RAISE EXCEPTION 'At least one payer is required.';
  END IF;
  IF p_shares IS NULL OR jsonb_typeof(p_shares) <> 'array' OR jsonb_array_length(p_shares) = 0 THEN
    RAISE EXCEPTION 'At least one participant share is required.';
  END IF;

  CREATE TEMP TABLE _qe_balances (
    p_key text PRIMARY KEY,
    display_name text NOT NULL,
    user_id uuid,
    paid numeric NOT NULL DEFAULT 0,
    owed numeric NOT NULL DEFAULT 0,
    balance numeric NOT NULL DEFAULT 0
  ) ON COMMIT DROP;

  -- Aggregate payers
  INSERT INTO _qe_balances (p_key, display_name, user_id, paid, owed)
  SELECT
    COALESCE('id:' || NULLIF(trim(COALESCE(e->>'user_id', '')), ''), 'name:' || lower(trim(e->>'name'))),
    trim(e->>'name'),
    NULLIF(trim(COALESCE(e->>'user_id', '')), '')::uuid,
    GREATEST(0, COALESCE((e->>'amount')::numeric, 0)),
    0
  FROM jsonb_array_elements(p_payers) AS e
  WHERE trim(COALESCE(e->>'name', '')) <> '' AND COALESCE((e->>'amount')::numeric, 0) > 0
  ON CONFLICT (p_key) DO UPDATE
    SET paid = _qe_balances.paid + EXCLUDED.paid;

  -- Aggregate shares
  INSERT INTO _qe_balances (p_key, display_name, user_id, paid, owed)
  SELECT
    COALESCE('id:' || NULLIF(trim(COALESCE(e->>'user_id', '')), ''), 'name:' || lower(trim(e->>'name'))),
    trim(e->>'name'),
    NULLIF(trim(COALESCE(e->>'user_id', '')), '')::uuid,
    0,
    GREATEST(0, COALESCE((e->>'amount')::numeric, 0))
  FROM jsonb_array_elements(p_shares) AS e
  WHERE trim(COALESCE(e->>'name', '')) <> '' AND COALESCE((e->>'amount')::numeric, 0) > 0
  ON CONFLICT (p_key) DO UPDATE
    SET owed = _qe_balances.owed + EXCLUDED.owed;

  SELECT COALESCE(SUM(paid), 0), COALESCE(SUM(owed), 0)
  INTO v_total_paid, v_total_shares
  FROM _qe_balances;

  IF v_total_paid <= 0 THEN
    RAISE EXCEPTION 'Expense amount must be greater than zero.';
  END IF;
  IF ABS(v_total_paid - v_total_shares) > 0.05 THEN
    RAISE EXCEPTION 'Total paid (%) must match total shares (%).', v_total_paid, v_total_shares;
  END IF;

  UPDATE _qe_balances SET balance = ROUND((paid - owed)::numeric, 2);

  -- Create locked quick-expense session linked to the trip
  INSERT INTO public.sessions (
    id, name, venue_name, status, host_id, trip_id, session_kind, expense_category, expense_at, created_at
  ) VALUES (
    p_session_id,
    trim(p_title),
    trim(p_title),
    'locked',
    v_uid,
    p_trip_id,
    'quick',
    COALESCE(NULLIF(trim(COALESCE(p_category, '')), ''), 'other'),
    COALESCE(p_expense_at, now()),
    COALESCE(p_expense_at, now())
  );

  INSERT INTO public.session_secrets (session_id, pin)
  VALUES (p_session_id, '0000')
  ON CONFLICT (session_id) DO NOTHING;

  INSERT INTO public.members (session_id, name, user_id, paid_amount)
  SELECT p_session_id, display_name, user_id, ROUND(paid, 2)
  FROM _qe_balances;

  -- Greedy minimum-transfer matching inside Postgres
  LOOP
    SELECT * INTO v_debtor
    FROM _qe_balances
    WHERE balance < -0.01
    ORDER BY balance ASC, display_name ASC
    LIMIT 1;

    SELECT * INTO v_creditor
    FROM _qe_balances
    WHERE balance > 0.01
    ORDER BY balance DESC, display_name ASC
    LIMIT 1;

    EXIT WHEN v_debtor IS NULL OR v_creditor IS NULL;

    v_transfer := ROUND(LEAST(-v_debtor.balance, v_creditor.balance), 2);
    EXIT WHEN v_transfer <= 0.01;

    INSERT INTO public.ledger (
      session_id,
      creditor_id,
      creditor_fallback_name,
      debtor_id,
      debtor_fallback_name,
      amount,
      settled
    ) VALUES (
      p_session_id,
      v_creditor.user_id,
      v_creditor.display_name,
      v_debtor.user_id,
      v_debtor.display_name,
      v_transfer,
      false
    );

    UPDATE _qe_balances SET balance = balance + v_transfer WHERE p_key = v_debtor.p_key;
    UPDATE _qe_balances SET balance = balance - v_transfer WHERE p_key = v_creditor.p_key;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.link_session_to_trip(
  p_session_id text,
  p_trip_id text DEFAULT NULL::text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.is_session_host(p_session_id) THEN
    RAISE EXCEPTION 'Only the bill host can link or unlink a session.';
  END IF;
  IF p_trip_id IS NOT NULL AND NOT public.is_trip_participant(p_trip_id) THEN
    RAISE EXCEPTION 'You must be a participant of the target trip.';
  END IF;

  UPDATE public.sessions
  SET trip_id = p_trip_id
  WHERE id = p_session_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.settle_trip_ledger(
  p_trip_id text,
  p_party_a_id uuid DEFAULT NULL::uuid,
  p_party_a_name text DEFAULT NULL::text,
  p_party_b_id uuid DEFAULT NULL::uuid,
  p_party_b_name text DEFAULT NULL::text
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_count integer := 0;
  v_settle_all boolean := (
    p_party_a_id IS NULL AND NULLIF(trim(COALESCE(p_party_a_name, '')), '') IS NULL
    AND p_party_b_id IS NULL AND NULLIF(trim(COALESCE(p_party_b_name, '')), '') IS NULL
  );
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF v_settle_all THEN
    IF NOT public.is_trip_host(p_trip_id) THEN
      RAISE EXCEPTION 'Only the trip host can settle the entire trip at once.';
    END IF;

    UPDATE public.ledger l
    SET settled = true
    FROM public.sessions s
    WHERE l.session_id = s.id
      AND s.trip_id = p_trip_id
      AND l.settled = false;

    GET DIAGNOSTICS v_count = ROW_COUNT;
    RETURN v_count;
  END IF;

  IF NOT (
    public.is_trip_host(p_trip_id)
    OR v_uid = p_party_a_id
    OR v_uid = p_party_b_id
  ) THEN
    RAISE EXCEPTION 'Only the trip host or involved parties can settle this transfer.';
  END IF;

  UPDATE public.ledger l
  SET settled = true
  FROM public.sessions s
  WHERE l.session_id = s.id
    AND s.trip_id = p_trip_id
    AND l.settled = false
    AND (
      (
        (
          (p_party_a_id IS NOT NULL AND l.creditor_id = p_party_a_id)
          OR (p_party_a_id IS NULL AND l.creditor_id IS NULL AND lower(trim(l.creditor_fallback_name)) = lower(trim(COALESCE(p_party_a_name, ''))))
        )
        AND (
          (p_party_b_id IS NOT NULL AND l.debtor_id = p_party_b_id)
          OR (p_party_b_id IS NULL AND l.debtor_id IS NULL AND lower(trim(l.debtor_fallback_name)) = lower(trim(COALESCE(p_party_b_name, ''))))
        )
      )
      OR (
        (
          (p_party_b_id IS NOT NULL AND l.creditor_id = p_party_b_id)
          OR (p_party_b_id IS NULL AND l.creditor_id IS NULL AND lower(trim(l.creditor_fallback_name)) = lower(trim(COALESCE(p_party_b_name, ''))))
        )
        AND (
          (p_party_a_id IS NOT NULL AND l.debtor_id = p_party_a_id)
          OR (p_party_a_id IS NULL AND l.debtor_id IS NULL AND lower(trim(l.debtor_fallback_name)) = lower(trim(COALESCE(p_party_a_name, ''))))
        )
      )
    );

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

-- 8. Least-Privilege Grants & Realtime Publication
REVOKE ALL ON TABLE public.trips FROM anon;
REVOKE ALL ON TABLE public.trip_secrets FROM anon;
REVOKE ALL ON TABLE public.trip_participants FROM anon;
REVOKE ALL ON TABLE public.trip_members FROM anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.venues FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.trips TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.trip_secrets TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.trip_participants TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.trip_members TO authenticated;

GRANT ALL ON TABLE public.trips TO service_role;
GRANT ALL ON TABLE public.trip_secrets TO service_role;
GRANT ALL ON TABLE public.trip_participants TO service_role;
GRANT ALL ON TABLE public.trip_members TO service_role;

REVOKE ALL ON FUNCTION public.is_trip_host(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_trip_host(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_trip_participant(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_trip_participant(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.create_session_room(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_session_room(text, text, text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.create_trip_workspace(text, text, text, text, date, date, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_trip_workspace(text, text, text, text, date, date, jsonb) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.join_trip_with_pin(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_trip_with_pin(text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_trip_host_pin(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_trip_host_pin(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.add_trip_quick_expense(text, text, text, text, timestamptz, jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.add_trip_quick_expense(text, text, text, text, timestamptz, jsonb, jsonb) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.link_session_to_trip(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.link_session_to_trip(text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.settle_trip_ledger(text, uuid, text, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.settle_trip_ledger(text, uuid, text, uuid, text) TO authenticated, service_role;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.trips;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.trip_members;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.trip_participants;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;