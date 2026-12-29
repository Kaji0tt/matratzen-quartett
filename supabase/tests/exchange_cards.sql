-- Run after all migrations. Everything is rolled back.
BEGIN;
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('9d000000-0000-0000-0000-000000000001', 'exchange_a@example.invalid', '{"username":"mq_exchange_a"}'),
  ('9d000000-0000-0000-0000-000000000002', 'exchange_b@example.invalid', '{"username":"mq_exchange_b"}');
-- Only the cards below may be in play: 12 standard ones, then 13 common and 14 rare to draw, 15 by A.
UPDATE public.cards SET is_approved = FALSE;
INSERT INTO public.cards (id, name, description, image_url, photographer_id, rarity, is_approved, created_at,
  stat_witterung, stat_flecken, stat_ambiente, stat_komfort, stat_charakter)
SELECT ('9d000000-0000-0000-0000-0000000001' || lpad(n::TEXT, 2, '0'))::UUID, 'Exchange test ' || n, 'Reserved regression test card',
  'https://example.invalid/test.jpg', ('9d000000-0000-0000-0000-00000000000' || CASE n WHEN 15 THEN 1 ELSE 2 END)::UUID,
  (CASE n WHEN 14 THEN 'rare' ELSE 'common' END)::public.rarity, TRUE, now() + n * INTERVAL '1 minute',
  CASE n WHEN 14 THEN 80 ELSE 60 END, 50, 40, 40, 30
FROM generate_series(1, 15) AS n;
-- Copies 1-9: common of A. 11-13: rare of A. 21: A's creator copy. 31: common of B.
INSERT INTO public.user_cards (id, user_id, card_id, acquisition_type)
SELECT ('9d000000-0000-0000-0000-0000000002' || lpad(n::TEXT, 2, '0'))::UUID,
  ('9d000000-0000-0000-0000-00000000000' || CASE n WHEN 31 THEN 2 ELSE 1 END)::UUID,
  ('9d000000-0000-0000-0000-0000000001' || CASE WHEN n BETWEEN 11 AND 13 THEN 14 WHEN n = 21 THEN 15 ELSE 13 END)::UUID,
  (CASE n WHEN 21 THEN 'gift' ELSE 'booster' END)::public.acquisition_type
FROM unnest(ARRAY[1,2,3,4,5,6,7,8,9,11,12,13,21,31]) AS n;
UPDATE public.profiles SET cards_collected = 13 WHERE id = '9d000000-0000-0000-0000-000000000001';

SELECT set_config('request.jwt.claims', '{"sub":"9d000000-0000-0000-0000-000000000001","role":"authenticated"}', TRUE);
SELECT set_config('request.jwt.claim.sub', '9d000000-0000-0000-0000-000000000001', TRUE);
SET LOCAL ROLE authenticated;
DO $$
DECLARE
  c TEXT := '9d000000-0000-0000-0000-0000000002';
  ids UUID[] := ARRAY(SELECT (c || lpad(n::TEXT, 2, '0'))::UUID FROM generate_series(1, 9) AS n);
  rare UUID[] := ARRAY(SELECT (c || n)::UUID FROM generate_series(11, 13) AS n);
  request UUID := '9d000000-0000-0000-0000-000000000401';
  result JSONB;
  failed BOOLEAN;
  bad RECORD;
BEGIN
  FOR bad IN SELECT * FROM (VALUES
    ('four', ids[1:4]), ('six', ids[1:6]), ('null', NULL::UUID[]),
    ('duplicate', ids[1:4] || ids[1]), ('null element', ids[1:4] || NULL::UUID),
    ('foreign', ids[1:4] || (c || '31')::UUID), ('creator', ids[1:4] || (c || '21')::UUID)) AS v(label, copies)
  LOOP
    failed := FALSE;
    BEGIN PERFORM public.exchange_cards(bad.copies, gen_random_uuid()); EXCEPTION WHEN invalid_parameter_value THEN failed := TRUE; END;
    IF NOT failed THEN RAISE EXCEPTION 'Accepted bad copies: %', bad.label; END IF;
  END LOOP;
  IF (SELECT count(*) FROM public.user_cards WHERE user_id = auth.uid()) <> 13 THEN RAISE EXCEPTION 'A refused exchange cost cards'; END IF;

  -- Mixed rarities are fine.
  result := public.exchange_cards(ids[1:3] || rare[1:2], request);
  IF result->'card'->>'name' IS NULL OR result->'card'->'stat_modifiers' IS NULL
    OR (result->'card'->>'id') < '9d000000-0000-0000-0000-000000000113' THEN RAISE EXCEPTION 'No proper card was given: %', result; END IF;
  IF public.exchange_cards(ids[1:3] || rare[1:2], request) <> result THEN RAISE EXCEPTION 'A repeat must return the same card'; END IF;
  IF (SELECT count(*) FROM public.user_cards WHERE user_id = auth.uid()) <> 9
    OR (SELECT cards_collected FROM public.profiles WHERE id = auth.uid()) <> 9 THEN RAISE EXCEPTION 'Five must go and one must come'; END IF;
  IF EXISTS (SELECT 1 FROM public.user_cards WHERE id = ANY (ids[1:3] || rare[1:2])) THEN RAISE EXCEPTION 'The wrong copies went'; END IF;
  failed := FALSE;
  BEGIN PERFORM public.exchange_cards(ids[1:3] || rare[1:2], gen_random_uuid()); EXCEPTION WHEN invalid_parameter_value THEN failed := TRUE; END;
  IF NOT failed THEN RAISE EXCEPTION 'Copies were exchanged twice'; END IF;
  failed := FALSE;
  BEGIN PERFORM 1 FROM public.card_exchanges; EXCEPTION WHEN insufficient_privilege THEN failed := TRUE; END;
  IF NOT failed THEN RAISE EXCEPTION 'Browsers must not reach the log'; END IF;
END $$;
RESET ROLE;

-- Nothing to draw: the cards stay.
UPDATE public.cards SET is_approved = FALSE WHERE id::TEXT > '9d000000-0000-0000-0000-000000000112' AND id::TEXT LIKE '9d%';
SET LOCAL ROLE authenticated;
DO $$
DECLARE failed BOOLEAN := FALSE;
BEGIN
  BEGIN
    PERFORM public.exchange_cards(ARRAY(SELECT ('9d000000-0000-0000-0000-00000000020' || n)::UUID FROM generate_series(5, 9) AS n), gen_random_uuid());
  EXCEPTION WHEN no_data_found THEN failed := TRUE; END;
  IF NOT failed OR (SELECT count(*) FROM public.user_cards WHERE user_id = auth.uid()) <> 9 THEN RAISE EXCEPTION 'Cards were lost without a new one'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
  IF has_function_privilege('anon', 'public.exchange_cards(UUID[], UUID)', 'EXECUTE') THEN RAISE EXCEPTION 'Guests must not exchange'; END IF;
END $$;
ROLLBACK;
SELECT 'exchange_cards_passed' AS result;
