-- Run after all migrations. Everything is rolled back.
BEGIN;
INSERT INTO auth.users (id, email, raw_user_meta_data)
SELECT ('9e000000-0000-0000-0000-00000000000' || n)::UUID, 'trade_' || n || '@example.invalid', jsonb_build_object('username', 'mq_trade_' || n)
FROM generate_series(1, 3) AS n;
INSERT INTO public.cards (id, name, description, image_url, photographer_id, rarity, is_approved,
  stat_witterung, stat_flecken, stat_ambiente, stat_komfort, stat_charakter)
VALUES ('9e000000-0000-0000-0000-000000000101', 'Trading test', 'Reserved regression test card',
  'https://example.invalid/test.jpg', '9e000000-0000-0000-0000-000000000001', 'common', TRUE, 60, 50, 40, 40, 30);
-- Copies 11-15 belong to player 1, 21-27 to player 2, 31 to player 3. 15 is player 1's creator copy.
INSERT INTO public.user_cards (id, user_id, card_id, acquisition_type)
SELECT ('9e000000-0000-0000-0000-0000000002' || n)::UUID, ('9e000000-0000-0000-0000-00000000000' || n / 10)::UUID,
  '9e000000-0000-0000-0000-000000000101', (CASE n WHEN 15 THEN 'gift' ELSE 'booster' END)::public.acquisition_type
FROM unnest(ARRAY[11,12,13,14,15,21,22,23,24,25,26,27,31]) AS n;
UPDATE public.profiles SET coins = 500, cards_collected = 5 WHERE id::TEXT LIKE '9e000000%';

CREATE FUNCTION pg_temp.c(n INTEGER) RETURNS UUID LANGUAGE sql AS $$ SELECT ('9e000000-0000-0000-0000-0000000002' || n)::UUID $$;
CREATE FUNCTION pg_temp.p(n INTEGER) RETURNS UUID LANGUAGE sql AS $$ SELECT ('9e000000-0000-0000-0000-00000000000' || n)::UUID $$;
CREATE FUNCTION pg_temp.login(n INTEGER) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.p(n), 'role', 'authenticated')::TEXT, TRUE) $$;
CREATE FUNCTION pg_temp.fails(p_label TEXT, p_sql TEXT, p_state TEXT DEFAULT '22023') RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE v_state TEXT := 'none';
BEGIN
  BEGIN EXECUTE p_sql; EXCEPTION WHEN OTHERS THEN v_state := SQLSTATE; END;
  IF v_state <> p_state THEN RAISE EXCEPTION '%: expected %, got %', p_label, p_state, v_state; END IF;
END $$;
CREATE FUNCTION pg_temp.ok(p_label TEXT, p_ok BOOLEAN) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'Failed: %', p_label; END IF; END $$;

SET LOCAL ROLE authenticated;
DO $$
DECLARE v_offer UUID; v_other UUID; v_mods JSONB;
BEGIN
  -- Listing
  PERFORM pg_temp.login(1);
  PERFORM pg_temp.fails('price 0', 'SELECT public.list_card(pg_temp.c(11), 0)');
  PERFORM pg_temp.fails('foreign copy', 'SELECT public.list_card(pg_temp.c(21), 10)');
  PERFORM pg_temp.fails('null copy', 'SELECT public.list_card(NULL, 10)');
  PERFORM pg_temp.fails('creator copy', 'SELECT public.list_card(pg_temp.c(15), 10)');
  PERFORM pg_temp.fails('direct listing', 'UPDATE public.user_cards SET is_for_trade = TRUE WHERE id = pg_temp.c(11)', '42501');
  PERFORM pg_temp.fails('direct offer', 'INSERT INTO public.trade_offers (sender_id, receiver_id) VALUES (pg_temp.p(1), pg_temp.p(2))', '42501');
  PERFORM pg_temp.fails('private helper', 'SELECT private.move_copies(ARRAY[pg_temp.c(21)], pg_temp.p(1))', '42501');
  UPDATE public.user_cards SET is_favorite = TRUE WHERE id = pg_temp.c(11);
  PERFORM public.list_card(pg_temp.c(11), 200);
  PERFORM public.list_card(pg_temp.c(12));
  PERFORM public.list_card(pg_temp.c(13), 501);
  SELECT stat_modifiers INTO v_mods FROM public.user_cards WHERE id = pg_temp.c(11);
  PERFORM pg_temp.fails('own card', 'SELECT public.buy_card(pg_temp.c(11), 200)');

  -- Buying
  PERFORM pg_temp.login(2);
  PERFORM pg_temp.ok('only listed copies visible', (SELECT count(*) = 3 FROM public.user_cards WHERE user_id = pg_temp.p(1)));
  PERFORM pg_temp.fails('changed price', 'SELECT public.buy_card(pg_temp.c(11), 150)');
  PERFORM pg_temp.fails('null price', 'SELECT public.buy_card(pg_temp.c(11), NULL)');
  PERFORM pg_temp.fails('swap only', 'SELECT public.buy_card(pg_temp.c(12), NULL)');
  PERFORM pg_temp.fails('too expensive', 'SELECT public.buy_card(pg_temp.c(13), 501)');
  PERFORM pg_temp.fails('not listed', 'SELECT public.buy_card(pg_temp.c(14), 10)');
  PERFORM pg_temp.fails('unknown', 'SELECT public.buy_card(gen_random_uuid(), 10)');
  PERFORM public.buy_card(pg_temp.c(11), 200);
  PERFORM pg_temp.fails('buying twice', 'SELECT public.buy_card(pg_temp.c(11), 200)');
  PERFORM pg_temp.ok('copy moved unchanged', EXISTS (SELECT 1 FROM public.user_cards WHERE id = pg_temp.c(11) AND user_id = pg_temp.p(2)
    AND acquisition_type = 'trade' AND NOT is_for_trade AND trade_price IS NULL AND NOT is_favorite AND stat_modifiers = v_mods));
  PERFORM pg_temp.ok('coins moved', (SELECT array_agg(coins ORDER BY id) = ARRAY[700, 300] FROM public.profiles WHERE id IN (pg_temp.p(1), pg_temp.p(2))));
  PERFORM pg_temp.ok('counts moved', (SELECT array_agg(cards_collected ORDER BY id) = ARRAY[4, 6] FROM public.profiles WHERE id IN (pg_temp.p(1), pg_temp.p(2))));

  -- Offering
  PERFORM pg_temp.fails('empty offer', 'SELECT public.make_trade_offer(pg_temp.c(12), ''{}'', 0)');
  PERFORM pg_temp.fails('negative coins', 'SELECT public.make_trade_offer(pg_temp.c(12), ARRAY[pg_temp.c(21)], -5)');
  PERFORM pg_temp.fails('coins missing', 'SELECT public.make_trade_offer(pg_temp.c(12), ''{}'', 301)');
  PERFORM pg_temp.fails('six cards', 'SELECT public.make_trade_offer(pg_temp.c(12), ARRAY(SELECT pg_temp.c(n) FROM generate_series(21, 26) AS n))');
  PERFORM pg_temp.fails('duplicate', 'SELECT public.make_trade_offer(pg_temp.c(12), ARRAY[pg_temp.c(21), pg_temp.c(21)])');
  PERFORM pg_temp.fails('foreign card', 'SELECT public.make_trade_offer(pg_temp.c(12), ARRAY[pg_temp.c(31)])');
  PERFORM pg_temp.fails('unlisted card', 'SELECT public.make_trade_offer(pg_temp.c(14), ARRAY[pg_temp.c(21)])');
  v_offer := public.make_trade_offer(pg_temp.c(12), ARRAY[pg_temp.c(21), pg_temp.c(22)], 100);
  PERFORM pg_temp.fails('second offer', 'SELECT public.make_trade_offer(pg_temp.c(12), ARRAY[pg_temp.c(23)])');
  PERFORM pg_temp.fails('card in two offers', 'SELECT public.make_trade_offer(pg_temp.c(13), ARRAY[pg_temp.c(21)])');
  PERFORM pg_temp.fails('listing an offered card', 'SELECT public.list_card(pg_temp.c(21), 10)');
  PERFORM pg_temp.fails('recycling an offered card',
    'SELECT public.recycle_cards(ARRAY(SELECT pg_temp.c(n) FROM generate_series(21, 25) AS n), gen_random_uuid())');
  PERFORM pg_temp.fails('sender accepts', format('SELECT public.answer_trade_offer(%L, ''accepted'')', v_offer), '42501');

  PERFORM pg_temp.login(3);
  PERFORM pg_temp.ok('offers are private', NOT EXISTS (SELECT 1 FROM public.trade_offers) AND NOT EXISTS (SELECT 1 FROM public.trade_offer_cards)
    AND NOT EXISTS (SELECT 1 FROM public.user_cards WHERE id = pg_temp.c(21)));
  PERFORM pg_temp.fails('stranger answers', format('SELECT public.answer_trade_offer(%L, ''accepted'')', v_offer), '42501');
  v_other := public.make_trade_offer(pg_temp.c(12), ARRAY[pg_temp.c(31)]);

  PERFORM pg_temp.login(1);
  PERFORM pg_temp.ok('receiver sees the offered cards', (SELECT count(*) = 2 FROM public.user_cards WHERE id IN (pg_temp.c(21), pg_temp.c(22))));
  PERFORM pg_temp.fails('receiver cancels', format('SELECT public.answer_trade_offer(%L, ''cancelled'')', v_offer), '42501');
  PERFORM pg_temp.fails('invalid status', format('SELECT public.answer_trade_offer(%L, ''expired'')', v_offer), '42501');
  PERFORM public.answer_trade_offer(v_offer, 'accepted');
  PERFORM public.answer_trade_offer(v_offer, 'accepted');
  PERFORM pg_temp.ok('swapped once', (SELECT array_agg(coins ORDER BY id) = ARRAY[800, 200] FROM public.profiles WHERE id IN (pg_temp.p(1), pg_temp.p(2)))
    AND (SELECT count(*) = 2 FROM public.user_cards WHERE id IN (pg_temp.c(21), pg_temp.c(22)) AND user_id = pg_temp.p(1)));
  PERFORM pg_temp.ok('swap counts', (SELECT array_agg(cards_collected ORDER BY id) = ARRAY[5, 5] FROM public.profiles WHERE id IN (pg_temp.p(1), pg_temp.p(2))));
  PERFORM pg_temp.fails('answer after the end', format('SELECT public.answer_trade_offer(%L, ''declined'')', v_offer));

  PERFORM pg_temp.login(3);
  PERFORM pg_temp.ok('losing offer closed', (SELECT status = 'cancelled' FROM public.trade_offers WHERE id = v_other)
    AND (SELECT count(*) = 1 FROM public.notifications WHERE type = 'trade_declined'));
  -- Decline, cancel, withdraw
  v_other := public.make_trade_offer(pg_temp.c(13), ARRAY[pg_temp.c(31)]);
  PERFORM public.answer_trade_offer(v_other, 'cancelled');
  v_other := public.make_trade_offer(pg_temp.c(13), ARRAY[pg_temp.c(31)]);
  PERFORM pg_temp.login(1);
  PERFORM public.answer_trade_offer(v_other, 'declined');
  PERFORM pg_temp.login(3);
  v_other := public.make_trade_offer(pg_temp.c(13), '{}', 500);
  PERFORM pg_temp.login(1);
  PERFORM public.unlist_card(pg_temp.c(13));
  PERFORM pg_temp.fails('accepting after withdrawal', format('SELECT public.answer_trade_offer(%L, ''accepted'')', v_other));
  PERFORM public.list_card(pg_temp.c(13), 501);
  -- Coins spent in the meantime
  PERFORM pg_temp.login(2);
  v_offer := public.make_trade_offer(pg_temp.c(13), '{}', 200);
  PERFORM pg_temp.login(1);
  PERFORM public.list_card(pg_temp.c(14), 50);
  PERFORM pg_temp.login(2);
  PERFORM public.buy_card(pg_temp.c(14), 50);
  PERFORM pg_temp.login(1);
  PERFORM pg_temp.fails('sender is broke', format('SELECT public.answer_trade_offer(%L, ''accepted'')', v_offer));
  PERFORM pg_temp.ok('nothing moved', (SELECT coins = 850 FROM public.profiles WHERE id = pg_temp.p(1))
    AND EXISTS (SELECT 1 FROM public.user_cards WHERE id = pg_temp.c(13) AND user_id = pg_temp.p(1)));
  PERFORM set_config('test.offer', v_offer::TEXT, TRUE);
END $$;

RESET ROLE;
-- Expired offers can't be accepted and free their cards; banned players can't trade.
UPDATE public.trade_offers SET expires_at = now() - INTERVAL '1 minute' WHERE id = current_setting('test.offer')::UUID;
UPDATE public.profiles SET coins = 500 WHERE id = pg_temp.p(2);
UPDATE public.profiles SET is_banned = TRUE WHERE id = pg_temp.p(3);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.login(1);
  PERFORM pg_temp.fails('expired', 'SELECT public.answer_trade_offer(current_setting(''test.offer'')::UUID, ''accepted'')');
  PERFORM pg_temp.login(2);
  PERFORM public.make_trade_offer(pg_temp.c(13), '{}', 100);
  PERFORM pg_temp.login(3);
  PERFORM pg_temp.fails('banned', 'SELECT public.list_card(pg_temp.c(31), 10)', '42501');
END $$;
SET LOCAL ROLE anon;
SELECT pg_temp.fails('guest', 'SELECT public.buy_card(pg_temp.c(13), 501)', '42501');
RESET ROLE;
SELECT 'card trading ok' AS result;
ROLLBACK;
