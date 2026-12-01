-- ============================================================================
-- Stage 6B: Performance Indexes, CHECK Constraints, Pro Fair-Use Scan Ceiling,
-- and Server-Side Analytics / Friend Dossier RPCs (AUD-13, AUD-22)
-- ============================================================================

-- 1. Missing Performance Indexes
CREATE INDEX IF NOT EXISTS idx_claims_member_id
  ON public.claims USING btree (member_id);

CREATE INDEX IF NOT EXISTS idx_sessions_venue_name_norm
  ON public.sessions (LOWER(trim(venue_name)))
  WHERE venue_name IS NOT NULL AND status = 'locked';

-- 2. Defensive Data-Integrity CHECK Constraints
UPDATE public.members SET paid_amount = 0 WHERE paid_amount < 0;
UPDATE public.sessions SET service_charge_rate = 0 WHERE service_charge_rate < 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'members_paid_amount_nonnegative'
      AND conrelid = 'public.members'::regclass
  ) THEN
    ALTER TABLE public.members
      ADD CONSTRAINT members_paid_amount_nonnegative
      CHECK (paid_amount >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'sessions_sc_rate_valid'
      AND conrelid = 'public.sessions'::regclass
  ) THEN
    ALTER TABLE public.sessions
      ADD CONSTRAINT sessions_sc_rate_valid
      CHECK (service_charge_rate >= 0 AND service_charge_rate <= 100);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'sessions_status_check'
      AND conrelid = 'public.sessions'::regclass
  ) THEN
    ALTER TABLE public.sessions
      ADD CONSTRAINT sessions_status_check
      CHECK (status IN ('draft', 'locked', 'archived'));
  END IF;
END $$;

-- 3. Pro Fair-Use Ceiling in consume_ai_scan_quota + Unified refund_ai_scan_quota
-- Drop 2-arg signature first so PostgREST never hits overload ambiguity
DROP FUNCTION IF EXISTS public.consume_ai_scan_quota(uuid, integer);

CREATE OR REPLACE FUNCTION public.consume_ai_scan_quota(
  p_user_id uuid,
  p_monthly_limit integer DEFAULT 3,
  p_pro_fair_use_limit integer DEFAULT 300
) RETURNS TABLE(allowed boolean, is_pro boolean, scans_used integer)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_scans_used integer;
  v_last_reset timestamptz;
  v_pro_expires_at timestamptz;
  v_now timestamptz := now();
  v_rolled_over boolean;
  v_is_pro boolean;
  v_effective_limit integer;
BEGIN
  SELECT p.ai_scans_used, p.last_scan_reset, p.pro_expires_at
  INTO v_scans_used, v_last_reset, v_pro_expires_at
  FROM public.profiles p
  WHERE p.id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found.';
  END IF;

  v_scans_used := COALESCE(v_scans_used, 0);

  v_rolled_over := (
    EXTRACT(YEAR FROM timezone('UTC', v_now)) > EXTRACT(YEAR FROM timezone('UTC', COALESCE(v_last_reset, to_timestamp(0))))
    OR (
      EXTRACT(YEAR FROM timezone('UTC', v_now)) = EXTRACT(YEAR FROM timezone('UTC', COALESCE(v_last_reset, to_timestamp(0))))
      AND EXTRACT(MONTH FROM timezone('UTC', v_now)) > EXTRACT(MONTH FROM timezone('UTC', COALESCE(v_last_reset, to_timestamp(0))))
    )
  );

  IF v_rolled_over THEN
    v_scans_used := 0;
  END IF;

  v_is_pro := (v_pro_expires_at IS NOT NULL AND v_pro_expires_at > v_now);
  v_effective_limit := CASE WHEN v_is_pro THEN p_pro_fair_use_limit ELSE p_monthly_limit END;

  IF v_scans_used >= v_effective_limit THEN
    IF v_rolled_over THEN
      UPDATE public.profiles
      SET ai_scans_used = 0, last_scan_reset = v_now
      WHERE id = p_user_id;
    END IF;
    RETURN QUERY SELECT false, v_is_pro, v_scans_used;
    RETURN;
  END IF;

  UPDATE public.profiles
  SET
    ai_scans_used = v_scans_used + 1,
    last_scan_reset = CASE WHEN v_rolled_over THEN v_now ELSE COALESCE(last_scan_reset, v_now) END
  WHERE id = p_user_id;

  RETURN QUERY SELECT true, v_is_pro, v_scans_used + 1;
END;
$$;

CREATE OR REPLACE FUNCTION public.refund_ai_scan_quota(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  UPDATE public.profiles
  SET ai_scans_used = GREATEST(0, COALESCE(ai_scans_used, 0) - 1)
  WHERE id = p_user_id;
END;
$$;

-- 4. Server-Side Analytics Category & Tax Audit RPC (Replaces 3 client queries + full item download)
CREATE OR REPLACE FUNCTION public.get_personal_category_audit()
RETURNS TABLE(
  total_sessions_hosted integer,
  food_base numeric,
  liquor_high_tax_base numeric,
  taxes_and_sc numeric
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH hosted AS (
    SELECT s.id, s.is_sc_applicable, s.service_charge_rate
    FROM public.sessions s
    WHERE s.host_id = v_uid
  ),
  item_calcs AS (
    SELECT
      GREATEST(0, COALESCE(i.qty, 1) * COALESCE(i.price, 0)) AS base_amt,
      COALESCE(tp.rate, 5) AS tax_rate,
      (
        COALESCE(tp.rate, 5) > 5
        OR lower(COALESCE(tp.name, '')) ~ '(alcohol|liquor|vat|beer|wine|tobacco|sin|aerated)'
      ) AS is_liquor_or_sin,
      CASE
        WHEN h.is_sc_applicable AND COALESCE(i.apply_sc, true) THEN
          CASE
            WHEN COALESCE(h.service_charge_rate, 0) >= 0.5 THEN h.service_charge_rate / 100.0
            ELSE GREATEST(0, COALESCE(h.service_charge_rate, 0))
          END
        ELSE 0
      END AS sc_rate
    FROM hosted h
    JOIN public.items i ON i.session_id = h.id
    LEFT JOIN public.tax_presets tp ON tp.id = i.tax_preset_id
  )
  SELECT
    (SELECT COUNT(*)::integer FROM hosted) AS total_sessions_hosted,
    ROUND(COALESCE(SUM(CASE WHEN NOT is_liquor_or_sin THEN base_amt ELSE 0 END), 0), 2) AS food_base,
    ROUND(COALESCE(SUM(CASE WHEN is_liquor_or_sin THEN base_amt ELSE 0 END), 0), 2) AS liquor_high_tax_base,
    ROUND(
      COALESCE(
        SUM((base_amt * sc_rate) + ((base_amt + (base_amt * sc_rate)) * (tax_rate / 100.0))),
        0
      ),
      2
    ) AS taxes_and_sc
  FROM item_calcs;
END;
$$;

-- 5. Server-Side Friend Dossier RPC (Replaces 7 parallel client queries in FriendDossierSheet)
CREATE OR REPLACE FUNCTION public.get_friend_dossier(p_friend_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_result jsonb;
BEGIN
  IF v_uid IS NULL OR p_friend_id IS NULL THEN
    RETURN NULL;
  END IF;

  WITH my_sessions AS (
    SELECT session_id AS id FROM public.members WHERE user_id = v_uid
    UNION
    SELECT id FROM public.sessions WHERE host_id = v_uid
    UNION
    SELECT session_id AS id FROM public.session_participants WHERE user_id = v_uid
  ),
  friend_sessions AS (
    SELECT session_id AS id FROM public.members WHERE user_id = p_friend_id
    UNION
    SELECT id FROM public.sessions WHERE host_id = p_friend_id
    UNION
    SELECT session_id AS id FROM public.session_participants WHERE user_id = p_friend_id
  ),
  shared AS (
    SELECT s.id, s.name, s.venue_name, s.created_at
    FROM public.sessions s
    JOIN my_sessions ms ON ms.id = s.id
    JOIN friend_sessions fs ON fs.id = s.id
  ),
  top_venue AS (
    SELECT
      MIN(trim(COALESCE(NULLIF(trim(venue_name), ''), name))) AS display_venue,
      COUNT(*) AS cnt
    FROM shared
    WHERE trim(COALESCE(NULLIF(trim(venue_name), ''), name, '')) <> ''
      AND trim(COALESCE(NULLIF(trim(venue_name), ''), name, '')) !~* '^splitwise'
    GROUP BY lower(trim(COALESCE(NULLIF(trim(venue_name), ''), name)))
    ORDER BY cnt DESC, display_venue ASC
    LIMIT 1
  ),
  recent AS (
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', r.id,
        'title', COALESCE(NULLIF(trim(r.venue_name), ''), NULLIF(trim(r.name), ''), 'Dining Session'),
        'created_at', r.created_at
      )
      ORDER BY r.created_at DESC
    ) AS items
    FROM (
      SELECT id, name, venue_name, created_at
      FROM shared
      ORDER BY created_at DESC
      LIMIT 3
    ) r
  ),
  bal AS (
    SELECT
      COALESCE(SUM(CASE WHEN l.creditor_id = v_uid AND l.debtor_id = p_friend_id THEN l.amount ELSE 0 END), 0) AS owed_to_me,
      COALESCE(SUM(CASE WHEN l.debtor_id = v_uid AND l.creditor_id = p_friend_id THEN l.amount ELSE 0 END), 0) AS i_owe
    FROM public.ledger l
    WHERE l.settled = false
      AND (
        (l.creditor_id = v_uid AND l.debtor_id = p_friend_id)
        OR (l.debtor_id = v_uid AND l.creditor_id = p_friend_id)
      )
  )
  SELECT jsonb_build_object(
    'shared_session_count', (SELECT COUNT(*)::integer FROM shared),
    'favorite_venue', (SELECT display_venue FROM top_venue),
    'recent_sessions', COALESCE((SELECT items FROM recent), '[]'::jsonb),
    'gross_owed_to_me', ROUND((SELECT owed_to_me FROM bal), 2),
    'gross_i_owe', ROUND((SELECT i_owe FROM bal), 2)
  )
  INTO v_result;

  RETURN v_result;
END;
$$;

-- 6. Least-Privilege Function Grants
REVOKE ALL ON FUNCTION public.consume_ai_scan_quota(uuid, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.consume_ai_scan_quota(uuid, integer, integer) TO service_role;

REVOKE ALL ON FUNCTION public.refund_ai_scan_quota(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.refund_ai_scan_quota(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.get_personal_category_audit() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_personal_category_audit() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_friend_dossier(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_friend_dossier(uuid) TO authenticated, service_role;