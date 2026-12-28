-- Run after all migrations. Everything is rolled back.
BEGIN;
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('9c000000-0000-0000-0000-000000000001', 'deck_a@example.invalid', '{"username":"mq_deck_a"}'),
  ('9c000000-0000-0000-0000-000000000002', 'deck_b@example.invalid', '{"username":"mq_deck_b"}');
INSERT INTO public.cards (id, name, description, image_url, photographer_id, rarity, is_approved,
  stat_witterung, stat_flecken, stat_ambiente, stat_komfort, stat_charakter)
SELECT ('9c000000-0000-0000-0000-0000000001' || lpad(n::TEXT, 2, '0'))::UUID, 'Deck test ' || n, 'Reserved regression test card',
  'https://example.invalid/test.jpg', '9c000000-0000-0000-0000-000000000001', 'common', TRUE, 60, 50, 40, 40, 30
FROM generate_series(1, 14) AS n;
-- Everything but card 14, and card 1 twice.
INSERT INTO public.user_cards (user_id, card_id)
SELECT '9c000000-0000-0000-0000-000000000001', id FROM public.cards WHERE id::TEXT LIKE '9c000000-0000-0000-0000-0000000001%' AND name <> 'Deck test 14';
INSERT INTO public.user_cards (user_id, card_id) VALUES ('9c000000-0000-0000-0000-000000000001', '9c000000-0000-0000-0000-000000000101');

SELECT set_config('request.jwt.claims', '{"sub":"9c000000-0000-0000-0000-000000000001","role":"authenticated"}', TRUE);
SET LOCAL ROLE authenticated;
DO $$
DECLARE
  c TEXT := '9c000000-0000-0000-0000-0000000001';
  twelve UUID[] := ARRAY(SELECT (c || lpad(n::TEXT, 2, '0'))::UUID FROM generate_series(1, 12) AS n);
  failed BOOLEAN;
  bad RECORD;
BEGIN
  PERFORM public.save_deck('classic', twelve);
  PERFORM public.save_deck('classic', twelve[2:12] || (c || '13')::UUID);
  IF (SELECT count(*) FROM public.deck_cards) <> 12 OR EXISTS (SELECT 1 FROM public.deck_cards WHERE card_id = twelve[1]) THEN
    RAISE EXCEPTION 'The deck was not replaced';
  END IF;
  PERFORM public.save_deck('classic', '{}');
  IF EXISTS (SELECT 1 FROM public.deck_cards) THEN RAISE EXCEPTION 'The deck was not emptied'; END IF;
  PERFORM public.save_deck('classic', twelve[1:3]);
  IF (SELECT array_agg(card_id ORDER BY position) FROM public.deck_cards) <> twelve[1:3] THEN RAISE EXCEPTION 'A few own cards must be enough'; END IF;
  FOR bad IN SELECT * FROM (VALUES
    ('duplicate', 'classic', twelve[1:11] || (c || '01')::UUID),
    ('not owned', 'classic', twelve[1:11] || (c || '14')::UUID),
    ('too large', 'classic', twelve || (c || '13')::UUID),
    ('null', 'classic', twelve[1:11] || NULL::UUID),
    ('removed mode', 'quick', twelve[1:1])) AS v(label, mode, ids)
  LOOP
    failed := FALSE;
    BEGIN PERFORM public.save_deck(bad.mode, bad.ids); EXCEPTION WHEN invalid_parameter_value OR insufficient_privilege THEN failed := TRUE; END;
    IF NOT failed THEN RAISE EXCEPTION 'Accepted a bad deck: %', bad.label; END IF;
  END LOOP;
  failed := FALSE;
  BEGIN INSERT INTO public.deck_cards VALUES (auth.uid(), 'classic', (c || '05')::UUID, 1); EXCEPTION WHEN insufficient_privilege THEN failed := TRUE; END;
  IF NOT failed THEN RAISE EXCEPTION 'Direct writes must be refused'; END IF;
END $$;
SELECT set_config('request.jwt.claims', '{"sub":"9c000000-0000-0000-0000-000000000002","role":"authenticated"}', TRUE);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.deck_cards) THEN RAISE EXCEPTION 'Foreign decks are visible'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
  IF has_function_privilege('anon', 'public.save_deck(TEXT, UUID[])', 'EXECUTE') THEN RAISE EXCEPTION 'Guests must not save decks'; END IF;
END $$;
ROLLBACK;
