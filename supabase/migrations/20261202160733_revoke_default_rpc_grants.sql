-- Explicitly revoke default anon/authenticated EXECUTE grants on privileged & auth-only RPCs
REVOKE ALL ON FUNCTION public.consume_ai_scan_quota(uuid, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_ai_scan_quota(uuid, integer, integer) TO service_role;

REVOKE ALL ON FUNCTION public.refund_ai_scan_quota(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_ai_scan_quota(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.add_trip_quick_expense(text, text, text, text, timestamptz, jsonb, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_session_room(text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_trip_workspace(text, text, text, text, date, date, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_friend_dossier(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_personal_category_audit() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_trip_host_pin(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_trip_host(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_trip_participant(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.join_trip_with_pin(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.link_session_to_trip(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.settle_trip_ledger(text, uuid, text, uuid, text) FROM PUBLIC, anon;