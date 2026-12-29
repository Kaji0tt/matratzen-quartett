-- Every draw has the same odds, whatever the player owns: motifs that are still missing no longer come
-- first, and duplicates are possible at any time. Before, whoever only lacked legendary cards was
-- certain to get one with every draw. Cards a guest has already opened stay as they are.
BEGIN;

-- Rolls the rarity (78 / 17 / 4 / 1), then every motif of that rarity is equally likely. Standard cards
-- never come up. NULL when there is no card to give.
DROP FUNCTION private.draw_match_card(UUID[]);
CREATE FUNCTION private.draw_match_card()
RETURNS UUID
LANGUAGE sql
VOLATILE
SET search_path = ''
AS $$
  WITH pool AS MATERIALIZED (
    SELECT card.id, card.rarity FROM public.cards AS card
    WHERE card.is_approved AND card.id NOT IN (SELECT private.standard_deck())
  ), odds AS (
    SELECT rarity, SUM(weight) OVER (ORDER BY rank) AS cumulative, SUM(weight) OVER () AS total
    FROM (VALUES ('common'::public.rarity, 78, 0), ('rare', 17, 1), ('epic', 4, 2), ('legendary', 1, 3)) AS weights(rarity, weight, rank)
    WHERE rarity IN (SELECT rarity FROM pool)
  ), roll AS MATERIALIZED (SELECT random() AS value)
  SELECT id FROM pool
  WHERE rarity = (SELECT odds.rarity FROM odds, roll WHERE odds.cumulative > roll.value * odds.total ORDER BY odds.cumulative LIMIT 1)
  ORDER BY random() LIMIT 1
$$;

-- As before, only the draw no longer looks at the collection.
CREATE OR REPLACE FUNCTION private.grant_match_card(p_user_id UUID, p_guest_card JSONB DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_copy public.user_cards%ROWTYPE;
BEGIN
  INSERT INTO public.user_cards (user_id, card_id, acquisition_type, stat_modifiers)
  SELECT p_user_id, card.id, 'achievement', p_guest_card->'stat_modifiers' FROM public.cards AS card
  WHERE card.id = CASE WHEN p_guest_card IS NULL
    THEN (SELECT private.draw_match_card())
    ELSE (p_guest_card->>'id')::UUID END
  RETURNING * INTO v_copy;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  UPDATE public.profiles SET cards_collected = cards_collected + 1 WHERE id = p_user_id;
  RETURN private.match_card_json(v_copy.card_id, v_copy.stat_modifiers, v_copy.collectible_condition);
END;
$$;

-- Rolls the cards of one game for a guest.
DROP FUNCTION private.draw_guest_cards(INTEGER, UUID[]);
CREATE FUNCTION private.draw_guest_cards(p_count INTEGER)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cards JSONB := '[]';
  v_id UUID;
  v_modifiers JSONB;
BEGIN
  FOR i IN 1..p_count LOOP
    v_id := private.draw_match_card();
    EXIT WHEN v_id IS NULL;
    v_modifiers := private.roll_stat_modifiers();
    v_cards := v_cards || jsonb_build_array(private.match_card_json(v_id, v_modifiers, private.condition_for_modifiers(v_modifiers)));
  END LOOP;
  RETURN v_cards;
END;
$$;

REVOKE ALL ON FUNCTION private.draw_match_card(), private.draw_guest_cards(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.draw_guest_cards(INTEGER) TO service_role;

-- As before, without looking up what this guest has opened earlier.
CREATE OR REPLACE FUNCTION public.open_guest_reward(p_game_id UUID, p_player_id UUID, p_token_hash TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_reward public.game_rewards%ROWTYPE;
BEGIN
  SELECT * INTO v_reward FROM public.game_rewards
  WHERE game_id = p_game_id AND player_id = p_player_id AND token_hash = p_token_hash AND credited_at IS NULL
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF v_reward.cards IS NULL THEN
    v_reward.cards := private.draw_guest_cards(v_reward.card_count);
    UPDATE public.game_rewards SET cards = v_reward.cards WHERE game_id = p_game_id AND player_id = p_player_id;
  END IF;
  RETURN jsonb_build_object('cards', v_reward.cards);
END;
$$;

-- Only served that lookup.
DROP INDEX public.game_rewards_guest_idx;

NOTIFY pgrst, 'reload schema';
COMMIT;
