-- Five own copies, of any rarity, for one new card. It is drawn exactly like a card after a game.
BEGIN;

CREATE TABLE public.card_exchanges (
  user_id    UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  request_id UUID NOT NULL,
  card_ids   UUID[] NOT NULL CHECK (cardinality(card_ids) = 5),
  card       JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, request_id)
);

COMMENT ON TABLE public.card_exchanges IS
  'Log of exchanged cards: the motifs handed in and the new copy as shown to the player. Only exchange_cards reads or writes it; makes repeated requests harmless.';

ALTER TABLE public.card_exchanges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.card_exchanges FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.card_exchanges TO service_role;

-- Returns {card}, the same one when the request is repeated.
CREATE FUNCTION public.exchange_cards(p_copy_ids UUID[], p_request_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_ids UUID[] := coalesce(p_copy_ids, '{}');
  v_motifs UUID[];
  v_card JSONB;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Bitte melde dich an, um Karten zu tauschen.' USING ERRCODE = '42501';
  END IF;
  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'Für den Tausch fehlt die Anfrage-ID.' USING ERRCODE = '22023';
  END IF;

  -- Serialises parallel requests of the same account.
  PERFORM 1 FROM public.profiles WHERE id = v_user AND NOT is_banned FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dein Profil kann gerade keine Karten tauschen.' USING ERRCODE = '42501';
  END IF;

  SELECT card INTO v_card FROM public.card_exchanges WHERE user_id = v_user AND request_id = p_request_id;
  IF FOUND THEN
    RETURN jsonb_build_object('card', v_card);
  END IF;

  IF cardinality(v_ids) <> 5 OR (SELECT count(DISTINCT id) FROM unnest(v_ids) AS id) <> 5 THEN
    RAISE EXCEPTION 'Zum Tauschen brauchst du genau 5 verschiedene Exemplare.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.user_cards AS copy JOIN public.cards AS card ON card.id = copy.card_id
    WHERE copy.id = ANY (v_ids) AND copy.user_id = v_user
      AND (copy.manual_entry_id IS NOT NULL OR (copy.acquisition_type = 'gift' AND card.photographer_id = v_user))
  ) THEN
    RAISE EXCEPTION 'Editor- und Creator-Karten lassen sich nicht tauschen.' USING ERRCODE = '22023';
  END IF;

  WITH gone AS (DELETE FROM public.user_cards WHERE id = ANY (v_ids) AND user_id = v_user RETURNING card_id)
  SELECT array_agg(card_id) INTO v_motifs FROM gone;
  -- An error undoes the deletion.
  IF coalesce(cardinality(v_motifs), 0) <> 5 THEN
    RAISE EXCEPTION 'Mindestens eine dieser Karten gehört dir nicht mehr.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.profiles SET cards_collected = greatest(cards_collected - 5, 0) WHERE id = v_user;

  v_card := private.grant_match_card(v_user);
  IF v_card IS NULL THEN
    RAISE EXCEPTION 'Gerade gibt es keine Karte zu ziehen. Deine Karten bleiben dir.' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.card_exchanges (user_id, request_id, card_ids, card) VALUES (v_user, p_request_id, v_motifs, v_card);
  RETURN jsonb_build_object('card', v_card);
END;
$$;

REVOKE ALL ON FUNCTION public.exchange_cards(UUID[], UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.exchange_cards(UUID[], UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
