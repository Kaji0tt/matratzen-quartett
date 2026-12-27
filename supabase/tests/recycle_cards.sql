-- Run after all migrations. Everything is rolled back.
BEGIN;
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('9d000000-0000-0000-0000-000000000001', 'recycle_a@example.invalid', '{"username":"mq_recycle_a"}'),
  ('9d000000-0000-0000-0000-000000000002', 'recycle_b@example.invalid', '{"username":"mq_recycle_b"}');
-- Card 1 common (by B), card 2 rare (by B), card 3 common (by A).
INSERT INTO public.cards (id, name, description, image_url, photographer_id, rarity, is_approved,
  stat_witterung, stat_flecken, stat_ambiente, stat_komfort, stat_charakter)
SELECT ('9d000000-0000-0000-0000-00000000010' || n)::UUID, 'Recycling test ' || n, 'Reserved regression test card',
  'https://example.invalid/test.jpg', ('9d000000-0000-0000-0000-00000000000' || CASE n WHEN 3 THEN 1 ELSE 2 END)::UUID,
  (CASE n WHEN 2 THEN 'rare' ELSE 'common' END)::public.rarity, TRUE,
  CASE n WHEN 2 THEN 80 ELSE 60 END, 50, 40, 40, 30
FROM generate_series(1, 3) AS n;
-- Copies 1-9: common of A. 11-15: rare of A. 21: A's creator copy. 31: common of B.
INSERT INTO public.user_cards (id, user_id, card_id, acquisition_type)
SELECT ('9d000000-0000-0000-0000-0000000002' || lpad(n::TEXT, 2, '0'))::UUID,
  ('9d000000-0000-0000-0000-00000000000' || CASE n WHEN 31 THEN 2 ELSE 1 END)::UUID,
  ('9d000000-0000-0000-0000-00000000010' || CASE WHEN n BETWEEN 11 AND 15 THEN 2 WHEN n = 21 THEN 3 ELSE 1 END)::UUID,
  (CASE n WHEN 21 THEN 'gift' ELSE 'booster' END)::public.acquisition_type
FROM unnest(ARRAY[1,2,3,4,5,6,7,8,9,11,12,13,14,15,21,31]) AS n;
UPDATE public.profiles SET cards_collected = 15 WHERE id = '9d000000-0000-0000-0000-000000000001';
INSERT INTO public.trade_offers (id, sender_id, receiver_id) VALUES
  ('9d000000-0000-0000-0000-0000000003aa', '9d000000-0000-0000-0000-000000000001', '9d000000-0000-0000-0000-000000000002');
INSERT INTO public.trade_offer_cards (trade_offer_id, user_card_id, side) VALUES
  ('9d000000-0000-0000-0000-0000000003aa', '9d000000-0000-0000-0000-000000000209', 'offered');

SELECT set_config('request.jwt.claims', '{"sub":"9d000000-0000-0000-0000-000000000001","role":"authenticated"}', TRUE);
SET LOCAL ROLE authenticated;
DO $$
DECLARE
  c TEXT := '9d000000-0000-0000-0000-0000000002';
  ids UUID[] := ARRAY(SELECT (c || lpad(n::TEXT, 2, '0'))::UUID FROM generate_series(1, 9) AS n);
  rare UUID[] := ARRAY(SELECT (c || n)::UUID FROM generate_series(11, 15) AS n);
  request UUID := '9d000000-0000-0000-0000-000000000401';
  failed BOOLEAN;
  bad RECORD;
BEGIN
  FOR bad IN SELECT * FROM (VALUES
    ('four', ids[1:4]), ('six', ids[1:6]), ('null', NULL::UUID[]),
    ('duplicate', ids[1:4] || ids[1]), ('null element', ids[1:4] || NULL::UUID),
    ('mixed rarity', ids[1:4] || rare[1]), ('foreign', ids[1:4] || (c || '31')::UUID),
    ('creator', ids[1:4] || (c || '21')::UUID), ('in trade', ids[1:4] || ids[9])) AS v(label, copies)
  LOOP
    failed := FALSE;
    BEGIN PERFORM public.recycle_cards(bad.copies, gen_random_uuid()); EXCEPTION WHEN invalid_parameter_value THEN failed := TRUE; END;
    IF NOT failed THEN RAISE EXCEPTION 'Accepted bad copies: %', bad.label; END IF;
  END LOOP;
  IF public.recycle_cards(ids[1:5], request) <> '{"reward":15,"coins":515,"replayed":false}' THEN RAISE EXCEPTION 'Common reward is wrong'; END IF;
  IF public.recycle_cards(ids[1:5], request) <> '{"reward":15,"coins":515,"replayed":true}' THEN RAISE EXCEPTION 'Repeat was not idempotent'; END IF;
  IF public.recycle_cards(rare, gen_random_uuid()) <> '{"reward":40,"coins":555,"replayed":false}' THEN RAISE EXCEPTION 'Rare reward is wrong'; END IF;
  IF (SELECT count(*) FROM public.user_cards WHERE user_id = auth.uid()) <> 5
    OR (SELECT cards_collected FROM public.profiles WHERE id = auth.uid()) <> 5 THEN RAISE EXCEPTION 'Wrong copies left'; END IF;
  failed := FALSE;
  BEGIN PERFORM public.recycle_cards(ids[1:5], gen_random_uuid()); EXCEPTION WHEN invalid_parameter_value THEN failed := TRUE; END;
  IF NOT failed THEN RAISE EXCEPTION 'Recycled copies were paid twice'; END IF;
  failed := FALSE;
  BEGIN INSERT INTO public.card_recyclings VALUES (auth.uid(), gen_random_uuid(), 'common', ids[1:5], 999); EXCEPTION WHEN insufficient_privilege THEN failed := TRUE; END;
  IF NOT failed THEN RAISE EXCEPTION 'Direct writes must be refused'; END IF;
END $$;
SELECT set_config('request.jwt.claims', '{"sub":"9d000000-0000-0000-0000-000000000002","role":"authenticated"}', TRUE);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.card_recyclings) THEN RAISE EXCEPTION 'Foreign recyclings are visible'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
  IF has_function_privilege('anon', 'public.recycle_cards(UUID[], UUID)', 'EXECUTE') THEN RAISE EXCEPTION 'Guests must not recycle'; END IF;
END $$;
ROLLBACK;
SELECT 'recycle_cards_passed' AS result;
