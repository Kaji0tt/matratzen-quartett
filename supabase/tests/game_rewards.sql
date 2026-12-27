-- Run after all migrations. Everything is rolled back.
BEGIN;
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('9b000000-0000-0000-0000-000000000001', 'reward_a@example.invalid', '{"username":"mq_reward_a"}'),
  ('9b000000-0000-0000-0000-000000000002', 'reward_b@example.invalid', '{"username":"mq_reward_b"}');
INSERT INTO public.game_rewards (game_id, player_id, token_hash, amount) VALUES
  ('9b000000-0000-0000-0000-0000000000a0', '9b000000-0000-0000-0000-0000000000a1', repeat('a', 64), 100),
  ('9b000000-0000-0000-0000-0000000000a0', '9b000000-0000-0000-0000-0000000000a2', repeat('b', 64), 50);
SET LOCAL ROLE service_role;
DO $$
DECLARE
  game UUID := '9b000000-0000-0000-0000-0000000000a0';
  seat_a UUID := '9b000000-0000-0000-0000-0000000000a1';
  seat_b UUID := '9b000000-0000-0000-0000-0000000000a2';
  user_a UUID := '9b000000-0000-0000-0000-000000000001';
  user_b UUID := '9b000000-0000-0000-0000-000000000002';
BEGIN
  IF public.credit_game_reward(game, seat_a, repeat('c', 64), user_a) IS NOT NULL THEN RAISE EXCEPTION 'Wrong token was accepted'; END IF;
  IF public.credit_game_reward(game, seat_a, repeat('a', 64), user_a) <> '{"amount":100,"coins":600}' THEN RAISE EXCEPTION 'Win was not credited'; END IF;
  IF public.credit_game_reward(game, seat_a, repeat('a', 64), user_a) <> '{"amount":100,"coins":600}' THEN RAISE EXCEPTION 'Repeat was credited twice'; END IF;
  IF public.credit_game_reward(game, seat_a, repeat('a', 64), user_b) IS NOT NULL THEN RAISE EXCEPTION 'Second account got the same reward'; END IF;
  IF public.credit_game_reward(game, seat_b, repeat('b', 64), user_a) IS NOT NULL THEN RAISE EXCEPTION 'One account cashed in two seats'; END IF;
  IF public.credit_game_reward(game, seat_b, repeat('b', 64), user_b) <> '{"amount":50,"coins":550}' THEN RAISE EXCEPTION 'Loss was not credited'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
  IF has_function_privilege('authenticated', 'public.credit_game_reward(UUID, UUID, TEXT, UUID)', 'EXECUTE')
    OR has_function_privilege('anon', 'public.credit_game_reward(UUID, UUID, TEXT, UUID)', 'EXECUTE')
    OR has_table_privilege('authenticated', 'public.game_rewards', 'SELECT') THEN
    RAISE EXCEPTION 'Browsers must not reach rewards';
  END IF;
END $$;
ROLLBACK;
