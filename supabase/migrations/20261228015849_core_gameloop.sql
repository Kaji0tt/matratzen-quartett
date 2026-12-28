-- Back to the core loop: play, unlock a card, extend the deck. Every finished multiplayer game brings
-- one card instead of coins. Boosters, coins, recycling and trading are switched off, their data stays.
BEGIN;

-- ── One card per finished game ──────────────────────────────────
ALTER TABLE public.game_rewards ALTER COLUMN amount DROP NOT NULL;
ALTER TABLE public.game_rewards ADD COLUMN card JSONB;
COMMENT ON TABLE public.game_rewards IS
  'One card per player and finished multiplayer game. Only the game edge function (service role) reads or writes them.';
COMMENT ON COLUMN public.game_rewards.amount IS 'Coins of games before 2026-12-28; no longer used.';
COMMENT ON COLUMN public.game_rewards.card IS 'The unlocked copy as shown to the player; NULL before crediting.';

-- The common cards everyone plays with. Same rule as standardDeck in src/lib/deck.ts.
CREATE FUNCTION private.standard_deck()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT id FROM public.cards WHERE is_approved AND rarity = 'common' ORDER BY created_at, id LIMIT 12
$$;

-- Gives the account one card and returns it in the shape of the app's Card type. The rarity is rolled
-- (78 / 17 / 4 / 1), standard cards never come up, and motifs the player lacks come first: duplicates
-- only appear once the collection is complete. NULL when there is no card to give.
CREATE FUNCTION private.grant_match_card(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_card public.cards%ROWTYPE;
  v_copy public.user_cards%ROWTYPE;
  v_missing BOOLEAN;
  v_roll DOUBLE PRECISION := random();
  v_rarity public.rarity;
BEGIN
  v_missing := EXISTS (
    SELECT 1 FROM public.cards AS card
    WHERE card.is_approved AND card.id NOT IN (SELECT private.standard_deck())
      AND NOT EXISTS (SELECT 1 FROM public.user_cards AS copy WHERE copy.user_id = p_user_id AND copy.card_id = card.id));

  SELECT weighted.rarity INTO v_rarity FROM (
    SELECT odds.rarity, SUM(odds.weight) OVER (ORDER BY odds.rank) AS cumulative, SUM(odds.weight) OVER () AS total
    FROM (VALUES ('common'::public.rarity, 78, 0), ('rare', 17, 1), ('epic', 4, 2), ('legendary', 1, 3)) AS odds(rarity, weight, rank)
    WHERE EXISTS (
      SELECT 1 FROM public.cards AS card
      WHERE card.is_approved AND card.rarity = odds.rarity AND card.id NOT IN (SELECT private.standard_deck())
        AND NOT (v_missing AND EXISTS (SELECT 1 FROM public.user_cards AS copy WHERE copy.user_id = p_user_id AND copy.card_id = card.id)))
  ) AS weighted
  WHERE weighted.cumulative > v_roll * weighted.total
  ORDER BY weighted.cumulative LIMIT 1;
  IF v_rarity IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT card.* INTO v_card FROM public.cards AS card
  WHERE card.is_approved AND card.rarity = v_rarity AND card.id NOT IN (SELECT private.standard_deck())
    AND NOT (v_missing AND EXISTS (SELECT 1 FROM public.user_cards AS copy WHERE copy.user_id = p_user_id AND copy.card_id = card.id))
  ORDER BY random() LIMIT 1;

  INSERT INTO public.user_cards (user_id, card_id, acquisition_type)
  VALUES (p_user_id, v_card.id, 'achievement') RETURNING * INTO v_copy;
  UPDATE public.profiles SET cards_collected = cards_collected + 1 WHERE id = p_user_id;

  RETURN jsonb_build_object(
    'id', v_card.id, 'name', v_card.name, 'description', v_card.description, 'rarity', v_card.rarity,
    'image_url', v_card.image_url, 'location', v_card.location, 'city', v_card.city, 'country', v_card.country,
    'stats', jsonb_build_object('witterung', v_card.stat_witterung, 'flecken', v_card.stat_flecken,
      'ambiente', v_card.stat_ambiente, 'komfort', v_card.stat_komfort, 'charakter', v_card.stat_charakter),
    'collectible_condition', v_copy.collectible_condition, 'stat_modifiers', v_copy.stat_modifiers,
    'photographer_id', v_card.photographer_id,
    'photographer_username', COALESCE(v_card.photographer_username,
      (SELECT username FROM public.profiles WHERE id = v_card.photographer_id), 'Unbekannt'),
    'created_at', v_card.created_at, 'is_approved', TRUE, 'report_count', 0, 'attributes', '[]'::JSONB
  );
END;
$$;

REVOKE ALL ON FUNCTION private.standard_deck(), private.grant_match_card(UUID) FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO service_role;
GRANT EXECUTE ON FUNCTION private.grant_match_card(UUID) TO service_role;

-- Returns {card}, the same one when the account asks again; NULL when there is nothing to credit.
CREATE OR REPLACE FUNCTION public.credit_game_reward(p_game_id UUID, p_player_id UUID, p_token_hash TEXT, p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_reward public.game_rewards%ROWTYPE;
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
    RETURN jsonb_build_object('card', v_reward.card);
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

  v_card := private.grant_match_card(p_user_id);
  UPDATE public.game_rewards SET card = v_card WHERE game_id = p_game_id AND player_id = p_player_id;
  RETURN jsonb_build_object('card', v_card);
END;
$$;

-- ── Decks: own cards extend the standard deck ───────────────────
COMMENT ON TABLE public.deck_cards IS
  'Own cards that extend the standard deck. Written only through save_deck; the game edge function reads mode classic when a game starts.';

-- Replaces the caller's own cards in the deck: 0 to 12, matching DECK_SIZE in src/lib/game-config.ts.
CREATE OR REPLACE FUNCTION public.save_deck(p_mode TEXT, p_card_ids UUID[])
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_ids UUID[] := coalesce(p_card_ids, '{}');
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Bitte melde dich an, um dein Deck zu speichern.' USING ERRCODE = '42501';
  END IF;
  IF p_mode IS DISTINCT FROM 'classic' THEN
    RAISE EXCEPTION 'Diesen Spielmodus gibt es nicht.' USING ERRCODE = '22023';
  END IF;
  IF cardinality(v_ids) > 12 THEN
    RAISE EXCEPTION 'In ein Deck passen höchstens 12 Karten.' USING ERRCODE = '22023';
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

-- ── Switched off: boosters, coins, recycling, trading ───────────
-- Without this, cards could still be bought through the API. A GRANT brings each of them back.
REVOKE EXECUTE ON FUNCTION
  public.open_booster(UUID, UUID),
  public.claim_daily_reward(),
  public.recycle_cards(UUID[], UUID),
  public.list_card(UUID, INTEGER),
  public.unlist_card(UUID),
  public.buy_card(UUID, INTEGER),
  public.make_trade_offer(UUID, UUID[], INTEGER),
  public.answer_trade_offer(UUID, public.trade_status)
FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
