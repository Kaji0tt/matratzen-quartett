-- Recycling: five copies of the same rarity are destroyed for coins.
BEGIN;

CREATE TABLE public.card_recyclings (
  user_id       UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  request_id    UUID NOT NULL,
  rarity        public.rarity NOT NULL,
  card_ids      UUID[] NOT NULL CHECK (cardinality(card_ids) = 5),
  coins_awarded INTEGER NOT NULL CHECK (coins_awarded > 0),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, request_id)
);

COMMENT ON TABLE public.card_recyclings IS
  'Log of recycled cards (motifs, not copies). Written only through recycle_cards; makes repeated requests harmless.';

ALTER TABLE public.card_recyclings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.card_recyclings FROM anon, authenticated;
GRANT SELECT ON public.card_recyclings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.card_recyclings TO service_role;
CREATE POLICY "Users view own recyclings" ON public.card_recyclings FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- Returns {reward, coins, replayed}. Rewards match RECYCLE_REWARDS in src/lib/recycling.ts.
CREATE FUNCTION public.recycle_cards(p_copy_ids UUID[], p_request_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_ids UUID[] := coalesce(p_copy_ids, '{}');
  v_coins INTEGER;
  v_reward INTEGER;
  v_rarity public.rarity;
  v_cards UUID[];
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Bitte melde dich an, um Karten zu recyceln.' USING ERRCODE = '42501';
  END IF;
  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'Für das Recycling fehlt die Anfrage-ID.' USING ERRCODE = '22023';
  END IF;

  -- Serialises parallel requests of the same account.
  SELECT coins INTO v_coins FROM public.profiles WHERE id = v_user AND NOT is_banned FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dein Profil kann gerade keine Karten recyceln.' USING ERRCODE = '42501';
  END IF;

  SELECT coins_awarded INTO v_reward FROM public.card_recyclings
  WHERE user_id = v_user AND request_id = p_request_id;
  IF FOUND THEN
    RETURN jsonb_build_object('reward', v_reward, 'coins', v_coins, 'replayed', TRUE);
  END IF;

  IF cardinality(v_ids) <> 5 OR (SELECT count(DISTINCT id) FROM unnest(v_ids) AS id) <> 5 THEN
    RAISE EXCEPTION 'Zum Recyceln brauchst du genau 5 verschiedene Exemplare.' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public.user_cards WHERE id = ANY (v_ids) AND user_id = v_user FOR UPDATE;
  SELECT array_agg(copy.card_id), min(card.rarity) INTO v_cards, v_rarity
  FROM public.user_cards AS copy JOIN public.cards AS card ON card.id = copy.card_id
  WHERE copy.id = ANY (v_ids) AND copy.user_id = v_user;
  IF coalesce(cardinality(v_cards), 0) <> 5 THEN
    RAISE EXCEPTION 'Mindestens eine dieser Karten gehört dir nicht mehr.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.cards WHERE id = ANY (v_cards) AND rarity <> v_rarity) THEN
    RAISE EXCEPTION 'Alle 5 Karten müssen die gleiche Seltenheit haben.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.user_cards AS copy JOIN public.cards AS card ON card.id = copy.card_id
    WHERE copy.id = ANY (v_ids)
      AND (copy.manual_entry_id IS NOT NULL OR (copy.acquisition_type = 'gift' AND card.photographer_id = v_user))
  ) THEN
    RAISE EXCEPTION 'Editor- und Creator-Karten lassen sich nicht recyceln.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.trade_offer_cards AS entry JOIN public.trade_offers AS offer ON offer.id = entry.trade_offer_id
    WHERE entry.user_card_id = ANY (v_ids) AND offer.status = 'pending' AND offer.expires_at > now()
  ) THEN
    RAISE EXCEPTION 'Mindestens eine dieser Karten steckt in einem offenen Tauschangebot.' USING ERRCODE = '22023';
  END IF;

  v_reward := CASE v_rarity::TEXT WHEN 'common' THEN 15 WHEN 'rare' THEN 40 WHEN 'epic' THEN 100 WHEN 'legendary' THEN 300 END;
  IF v_reward IS NULL THEN
    RAISE EXCEPTION 'Für diese Seltenheit gibt es kein Recycling.' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.user_cards WHERE id = ANY (v_ids) AND user_id = v_user;
  UPDATE public.profiles SET coins = coins + v_reward, cards_collected = greatest(cards_collected - 5, 0)
  WHERE id = v_user RETURNING coins INTO v_coins;
  INSERT INTO public.card_recyclings (user_id, request_id, rarity, card_ids, coins_awarded)
  VALUES (v_user, p_request_id, v_rarity, v_cards, v_reward);

  RETURN jsonb_build_object('reward', v_reward, 'coins', v_coins, 'replayed', FALSE);
END;
$$;

REVOKE ALL ON FUNCTION public.recycle_cards(UUID[], UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recycle_cards(UUID[], UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
