-- A win brings three cards, a shared first place two, everything else one. The game edge function
-- records the number at the end of a game (cardsForMatch in src/lib/game-config.ts).
BEGIN;

ALTER TABLE public.game_rewards ADD COLUMN card_count SMALLINT NOT NULL DEFAULT 1 CHECK (card_count BETWEEN 1 AND 3);
ALTER TABLE public.game_rewards RENAME COLUMN card TO cards;
UPDATE public.game_rewards SET cards = jsonb_build_array(cards) WHERE jsonb_typeof(cards) = 'object';

COMMENT ON TABLE public.game_rewards IS
  'Cards earned per player and finished multiplayer game. Only the game edge function (service role) reads or writes them.';
COMMENT ON COLUMN public.game_rewards.card_count IS 'How many cards this game brings; games before 2026-12-28 count as one.';
COMMENT ON COLUMN public.game_rewards.cards IS 'The unlocked copies as shown to the player, a JSON array; NULL before crediting.';

-- Returns {cards, card}, the same ones when the account asks again; NULL when there is nothing to credit.
-- `card` is the first of them, for browser tabs from before this change.
CREATE OR REPLACE FUNCTION public.credit_game_reward(p_game_id UUID, p_player_id UUID, p_token_hash TEXT, p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_reward public.game_rewards%ROWTYPE;
  v_cards JSONB := '[]';
  v_card JSONB;
BEGIN
  SELECT * INTO v_reward FROM public.game_rewards
  WHERE game_id = p_game_id AND player_id = p_player_id AND token_hash = p_token_hash
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF v_reward.credited_at IS NOT NULL THEN
    IF v_reward.user_id IS DISTINCT FROM p_user_id THEN
      RETURN NULL;
    END IF;
    RETURN jsonb_build_object('cards', COALESCE(v_reward.cards, '[]'), 'card', v_reward.cards->0);
  END IF;

  -- Serialises parallel rewards of one account, so it never gets the same missing motif twice.
  PERFORM 1 FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found' USING ERRCODE = 'P0002';
  END IF;
  BEGIN
    UPDATE public.game_rewards SET user_id = p_user_id, credited_at = now()
    WHERE game_id = p_game_id AND player_id = p_player_id;
  EXCEPTION WHEN unique_violation THEN
    RETURN NULL;
  END;

  FOR i IN 1..v_reward.card_count LOOP
    v_card := private.grant_match_card(p_user_id);
    EXIT WHEN v_card IS NULL;
    v_cards := v_cards || jsonb_build_array(v_card);
  END LOOP;
  UPDATE public.game_rewards SET cards = v_cards WHERE game_id = p_game_id AND player_id = p_player_id;
  RETURN jsonb_build_object('cards', v_cards, 'card', v_cards->0);
END;
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
