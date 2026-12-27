-- One deck per game mode for every account. The primary key guarantees that a card
-- (motif) appears at most once in a deck, however many copies the player owns.
BEGIN;

CREATE TABLE public.deck_cards (
  user_id  UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  mode     TEXT NOT NULL CHECK (mode IN ('classic', 'quick', 'sprint', 'hand')),
  card_id  UUID NOT NULL REFERENCES public.cards(id) ON DELETE CASCADE,
  position SMALLINT NOT NULL CHECK (position BETWEEN 1 AND 12),
  PRIMARY KEY (user_id, mode, card_id),
  UNIQUE (user_id, mode, position)
);

COMMENT ON TABLE public.deck_cards IS
  'Decks for multiplayer rooms. Written only through save_deck; the game edge function reads them when a game starts.';

CREATE INDEX deck_cards_card_id_idx ON public.deck_cards (card_id);

ALTER TABLE public.deck_cards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.deck_cards FROM anon, authenticated;
GRANT SELECT ON public.deck_cards TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.deck_cards TO service_role;
CREATE POLICY "Users view own decks" ON public.deck_cards FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- Replaces the caller's deck for one mode. Sizes match PLAYER_DECK_SIZE in src/lib/game-config.ts.
CREATE FUNCTION public.save_deck(p_mode TEXT, p_card_ids UUID[])
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_size INTEGER := CASE p_mode WHEN 'quick' THEN 8 WHEN 'classic' THEN 12 WHEN 'sprint' THEN 12 WHEN 'hand' THEN 12 END;
  v_ids UUID[] := coalesce(p_card_ids, '{}');
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Bitte melde dich an, um Decks zu speichern.' USING ERRCODE = '42501';
  END IF;
  IF v_size IS NULL THEN
    RAISE EXCEPTION 'Diesen Spielmodus gibt es nicht.' USING ERRCODE = '22023';
  END IF;
  IF cardinality(v_ids) <> v_size THEN
    RAISE EXCEPTION 'Ein Deck für diesen Modus braucht genau % Karten.', v_size USING ERRCODE = '22023';
  END IF;
  IF array_position(v_ids, NULL) IS NOT NULL
    OR (SELECT count(DISTINCT id) FROM unnest(v_ids) AS id) <> cardinality(v_ids) THEN
    RAISE EXCEPTION 'Jede Karte darf nur einmal im Deck sein.' USING ERRCODE = '22023';
  END IF;

  -- Serialises parallel saves of the same account.
  PERFORM 1 FROM public.profiles WHERE id = v_user AND NOT is_banned FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dein Profil ist nicht verfügbar.' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(v_ids) AS wanted(id)
    WHERE NOT EXISTS (SELECT 1 FROM public.user_cards WHERE user_id = v_user AND card_id = wanted.id)
  ) THEN
    RAISE EXCEPTION 'Du kannst nur Karten aus deiner Sammlung ins Deck nehmen.' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.deck_cards WHERE user_id = v_user AND mode = p_mode;
  INSERT INTO public.deck_cards (user_id, mode, card_id, position)
  SELECT v_user, p_mode, id, ordinality FROM unnest(v_ids) WITH ORDINALITY AS chosen(id, ordinality);
END;
$$;

REVOKE ALL ON FUNCTION public.save_deck(TEXT, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_deck(TEXT, UUID[]) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
