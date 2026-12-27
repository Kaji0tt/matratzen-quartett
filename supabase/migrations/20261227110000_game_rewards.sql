-- Rewards for finished multiplayer games. The `game` edge function writes one row per
-- player who stayed until the end; a signed-in player then has it credited exactly once.
BEGIN;

CREATE TABLE public.game_rewards (
  game_id     UUID NOT NULL,
  player_id   UUID NOT NULL,
  token_hash  TEXT NOT NULL CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  amount      INTEGER NOT NULL CHECK (amount BETWEEN 1 AND 100),
  user_id     UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  credited_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (game_id, player_id),
  -- One account cannot cash in two seats of the same game.
  UNIQUE (game_id, user_id)
);

COMMENT ON TABLE public.game_rewards IS
  'Federkerne earned in multiplayer games. Only the game edge function (service role) reads or writes them.';

CREATE INDEX game_rewards_open_idx ON public.game_rewards (created_at) WHERE credited_at IS NULL;
CREATE INDEX game_rewards_user_idx ON public.game_rewards (user_id);

ALTER TABLE public.game_rewards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.game_rewards FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_rewards TO service_role;

-- Returns {amount, coins}, also when the same account asks again; NULL when there is nothing to credit.
CREATE FUNCTION public.credit_game_reward(p_game_id UUID, p_player_id UUID, p_token_hash TEXT, p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_reward public.game_rewards%ROWTYPE;
  v_coins INTEGER;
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
    SELECT coins INTO v_coins FROM public.profiles WHERE id = p_user_id;
    RETURN jsonb_build_object('amount', v_reward.amount, 'coins', v_coins);
  END IF;

  BEGIN
    UPDATE public.game_rewards SET user_id = p_user_id, credited_at = now()
    WHERE game_id = p_game_id AND player_id = p_player_id;
  EXCEPTION WHEN unique_violation THEN
    RETURN NULL;
  END;

  UPDATE public.profiles SET coins = coins + v_reward.amount
  WHERE id = p_user_id
  RETURNING coins INTO v_coins;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found' USING ERRCODE = 'P0002';
  END IF;
  RETURN jsonb_build_object('amount', v_reward.amount, 'coins', v_coins);
END;
$$;

REVOKE ALL ON FUNCTION public.credit_game_reward(UUID, UUID, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_game_reward(UUID, UUID, TEXT, UUID) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
