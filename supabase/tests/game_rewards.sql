-- Run after all migrations. Everything is rolled back.
BEGIN;
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('9b000000-0000-0000-0000-000000000001', 'reward_a@example.invalid', '{"username":"mq_reward_a"}'),
  ('9b000000-0000-0000-0000-000000000002', 'reward_b@example.invalid', '{"username":"mq_reward_b"}');
-- Only the cards below may be in play: 12 standard ones and three to unlock.
UPDATE public.cards SET is_approved = FALSE;
INSERT INTO public.cards (id, name, description, image_url, photographer_id, rarity, is_approved, created_at,
  stat_witterung, stat_flecken, stat_ambiente, stat_komfort, stat_charakter)
SELECT ('9b000000-0000-0000-0000-0000000001' || lpad(n::TEXT, 2, '0'))::UUID, 'Reward test ' || n, 'Reserved regression test card',
  'https://example.invalid/test.jpg', '9b000000-0000-0000-0000-000000000002', 'common', TRUE, now() + n * INTERVAL '1 minute', 60, 50, 40, 40, 30
FROM generate_series(1, 15) AS n;
INSERT INTO public.game_rewards (game_id, player_id, token_hash, card_count)
SELECT ('9b000000-0000-0000-0000-0000000002' || lpad(n::TEXT, 2, '0'))::UUID, seat.id::UUID, seat.hash, CASE WHEN n = 6 THEN 3 ELSE 1 END
FROM generate_series(1, 6) AS n, (VALUES
  ('9b000000-0000-0000-0000-0000000000a1', repeat('a', 64)), ('9b000000-0000-0000-0000-0000000000a2', repeat('b', 64))) AS seat(id, hash);

SET LOCAL ROLE service_role;
DO $$
DECLARE
  g TEXT := '9b000000-0000-0000-0000-0000000002';
  seat_a UUID := '9b000000-0000-0000-0000-0000000000a1';
  seat_b UUID := '9b000000-0000-0000-0000-0000000000a2';
  user_a UUID := '9b000000-0000-0000-0000-000000000001';
  user_b UUID := '9b000000-0000-0000-0000-000000000002';
  first_card JSONB;
  next_card JSONB;
BEGIN
  IF public.credit_game_reward((g || '01')::UUID, seat_a, repeat('c', 64), user_a) IS NOT NULL THEN RAISE EXCEPTION 'Wrong token was accepted'; END IF;
  first_card := public.credit_game_reward((g || '01')::UUID, seat_a, repeat('a', 64), user_a);
  IF first_card->'cards'->0->>'name' IS NULL OR first_card->'cards'->0->'stats'->>'komfort' IS NULL
    OR first_card->'cards'->0->>'collectible_condition' IS NULL OR first_card->'cards'->0->>'photographer_username' <> 'mq_reward_b' THEN
    RAISE EXCEPTION 'No complete card was given: %', first_card;
  END IF;
  IF public.credit_game_reward((g || '01')::UUID, seat_a, repeat('a', 64), user_a) <> first_card THEN RAISE EXCEPTION 'A repeat must return the same card'; END IF;
  IF public.credit_game_reward((g || '01')::UUID, seat_a, repeat('a', 64), user_b) IS NOT NULL THEN RAISE EXCEPTION 'Second account got the same reward'; END IF;
  IF public.credit_game_reward((g || '01')::UUID, seat_b, repeat('b', 64), user_a) IS NOT NULL THEN RAISE EXCEPTION 'One account was rewarded for both seats'; END IF;

  -- A win: three cards at once, and the same three on a repeat.
  next_card := public.credit_game_reward((g || '06')::UUID, seat_b, repeat('b', 64), user_b);
  IF jsonb_array_length(next_card->'cards') <> 3 OR next_card->'card' <> next_card->'cards'->0 THEN
    RAISE EXCEPTION 'A win must bring three cards: %', next_card;
  END IF;
  IF public.credit_game_reward((g || '06')::UUID, seat_b, repeat('b', 64), user_b) <> next_card THEN RAISE EXCEPTION 'A repeat must return the same three cards'; END IF;

  -- Every further game brings a card, never a standard one.
  FOR n IN 2..4 LOOP
    next_card := public.credit_game_reward((g || '0' || n)::UUID, seat_a, repeat('a', 64), user_a);
    IF NOT coalesce(next_card->'cards'->0->>'id' BETWEEN '9b000000-0000-0000-0000-000000000113' AND '9b000000-0000-0000-0000-000000000115', FALSE) THEN
      RAISE EXCEPTION 'Only cards outside the standard deck may come up: %', next_card;
    END IF;
  END LOOP;
END $$;
RESET ROLE;
DO $$ BEGIN
  IF (SELECT count(*) FROM public.user_cards WHERE user_id = '9b000000-0000-0000-0000-000000000001') <> 4 THEN RAISE EXCEPTION 'Four games must bring four copies'; END IF;
  IF (SELECT cards_collected FROM public.profiles WHERE id = '9b000000-0000-0000-0000-000000000001') <> 4 THEN RAISE EXCEPTION 'The counter is wrong'; END IF;
  IF (SELECT count(*) FROM public.user_cards WHERE user_id = '9b000000-0000-0000-0000-000000000002') <> 3 THEN RAISE EXCEPTION 'A win must bring three copies'; END IF;
  -- Nothing to unlock: the game is credited without a card.
  UPDATE public.cards SET is_approved = FALSE WHERE id::TEXT > '9b000000-0000-0000-0000-000000000112' AND id::TEXT LIKE '9b%';
  IF public.credit_game_reward('9b000000-0000-0000-0000-000000000205', '9b000000-0000-0000-0000-0000000000a1', repeat('a', 64), '9b000000-0000-0000-0000-000000000001') <> '{"cards":[],"card":null}' THEN
    RAISE EXCEPTION 'Without cards nothing can be given';
  END IF;
  IF has_function_privilege('authenticated', 'public.credit_game_reward(UUID, UUID, TEXT, UUID)', 'EXECUTE')
    OR has_function_privilege('anon', 'public.credit_game_reward(UUID, UUID, TEXT, UUID)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'private.grant_match_card(UUID, JSONB)', 'EXECUTE')
    OR has_table_privilege('authenticated', 'public.game_rewards', 'SELECT') THEN
    RAISE EXCEPTION 'Browsers must not reach rewards';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::REGNAMESPACE
      AND proname IN ('open_booster', 'claim_daily_reward', 'recycle_cards', 'list_card', 'unlist_card', 'buy_card', 'make_trade_offer', 'answer_trade_offer')
      AND (has_function_privilege('authenticated', oid, 'EXECUTE') OR has_function_privilege('anon', oid, 'EXECUTE'))
  ) THEN
    RAISE EXCEPTION 'Boosters, coins, recycling and trading must be switched off';
  END IF;
END $$;

-- Guests: the cards are rolled once and move to the account exactly as they were seen.
UPDATE public.cards SET is_approved = TRUE WHERE id::TEXT LIKE '9b%';
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ('9b000000-0000-0000-0000-000000000003', 'reward_c@example.invalid', '{"username":"mq_reward_c"}');
INSERT INTO public.game_rewards (game_id, player_id, token_hash, card_count)
SELECT ('9b000000-0000-0000-0000-0000000003' || lpad(n::TEXT, 2, '0'))::UUID, '9b000000-0000-0000-0000-0000000000a3', repeat('d', 64), n
FROM generate_series(1, 2) AS n;
SET LOCAL ROLE service_role;
DO $$
DECLARE
  game_1 UUID := '9b000000-0000-0000-0000-000000000301';
  game_2 UUID := '9b000000-0000-0000-0000-000000000302';
  seat UUID := '9b000000-0000-0000-0000-0000000000a3';
  user_c UUID := '9b000000-0000-0000-0000-000000000003';
  one JSONB;
  two JSONB;
BEGIN
  IF public.open_guest_reward(game_1, seat, repeat('c', 64)) IS NOT NULL THEN RAISE EXCEPTION 'Wrong token opened guest cards'; END IF;
  one := public.open_guest_reward(game_1, seat, repeat('d', 64));
  IF public.open_guest_reward(game_1, seat, repeat('d', 64)) <> one THEN RAISE EXCEPTION 'A guest must get the same card again'; END IF;
  two := public.open_guest_reward(game_2, seat, repeat('d', 64));
  IF jsonb_array_length(one->'cards') <> 1 OR jsonb_array_length(two->'cards') <> 2 THEN
    RAISE EXCEPTION 'A guest must get as many cards as the game brings: % %', one, two;
  END IF;
  IF public.credit_game_reward(game_2, seat, repeat('d', 64), user_c)->'cards' <> two->'cards' THEN
    RAISE EXCEPTION 'The account must get the copies the guest has seen';
  END IF;
  IF (SELECT count(*) FROM public.user_cards AS copy JOIN jsonb_array_elements(two->'cards') AS card
      ON copy.card_id = (card->>'id')::UUID AND copy.stat_modifiers = card->'stat_modifiers' AND copy.collectible_condition = card->>'collectible_condition'
      WHERE copy.user_id = user_c) <> 2 THEN
    RAISE EXCEPTION 'The stored copies differ from what the guest has seen';
  END IF;
  IF public.open_guest_reward(game_2, seat, repeat('d', 64)) IS NOT NULL THEN RAISE EXCEPTION 'Credited cards must not open for guests'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
  IF has_function_privilege('authenticated', 'public.open_guest_reward(UUID, UUID, TEXT)', 'EXECUTE')
    OR has_function_privilege('anon', 'public.open_guest_reward(UUID, UUID, TEXT)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'private.draw_guest_cards(INTEGER)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Browsers must not open guest cards directly';
  END IF;
END $$;

-- The odds never depend on the collection: somebody who only lacks the legendary card gets it in 1 % of
-- the draws, like everybody else. The copy is taken away again, so that every draw starts out like this.
UPDATE public.cards SET rarity = 'rare', stat_witterung = 80 WHERE id = '9b000000-0000-0000-0000-000000000114';
UPDATE public.cards SET rarity = 'legendary', stat_witterung = 100, stat_flecken = 60 WHERE id = '9b000000-0000-0000-0000-000000000115';
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ('9b000000-0000-0000-0000-000000000004', 'reward_d@example.invalid', '{"username":"mq_reward_d"}');
INSERT INTO public.user_cards (user_id, card_id, acquisition_type)
SELECT '9b000000-0000-0000-0000-000000000004', id, 'achievement' FROM public.cards WHERE is_approved AND rarity <> 'legendary';
DO $$
DECLARE
  user_d UUID := '9b000000-0000-0000-0000-000000000004';
  v_rarity TEXT;
  v_legendary INTEGER := 0;
  v_common INTEGER := 0;
BEGIN
  FOR n IN 1..500 LOOP
    v_rarity := private.grant_match_card(user_d)->>'rarity';
    IF v_rarity = 'legendary' THEN
      v_legendary := v_legendary + 1;
      DELETE FROM public.user_cards WHERE user_id = user_d AND card_id = '9b000000-0000-0000-0000-000000000115';
    ELSIF v_rarity = 'common' THEN
      v_common := v_common + 1;
    END IF;
  END LOOP;
  -- Weights 78 / 17 / 1, as this catalogue has no epic card: 5 legendary and 406 common ones expected,
  -- the limits are more than six standard deviations away.
  IF v_legendary > 30 OR v_common NOT BETWEEN 345 AND 465 THEN
    RAISE EXCEPTION 'The odds depend on the collection: % legendary, % common of 500', v_legendary, v_common;
  END IF;
END $$;
ROLLBACK;
