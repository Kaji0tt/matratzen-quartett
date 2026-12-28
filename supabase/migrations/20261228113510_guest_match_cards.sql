-- Guests open their cards right away. The server rolls them once and remembers them with the game, so
-- creating an account later brings exactly the copies the guest has seen, values and condition included.
BEGIN;

COMMENT ON COLUMN public.game_rewards.cards IS
  'The unlocked copies as shown to the player, a JSON array. Filled without credited_at: opened by a guest, not on an account yet.';
CREATE INDEX game_rewards_guest_idx ON public.game_rewards (token_hash) WHERE credited_at IS NULL AND cards IS NOT NULL;

-- ── Copies may arrive with values that were already rolled ──────
-- Without a default, the trigger can tell "roll for me" (NULL) from given values. Browsers cannot insert
-- copies at all, see protect_collection_ownership.
ALTER TABLE public.user_cards ALTER COLUMN stat_modifiers DROP DEFAULT;

CREATE FUNCTION private.roll_stat_modifiers()
RETURNS JSONB
LANGUAGE sql
VOLATILE
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'witterung', floor(random() * 11)::INTEGER - 5,
    'flecken', floor(random() * 11)::INTEGER - 5,
    'ambiente', floor(random() * 11)::INTEGER - 5,
    'komfort', floor(random() * 11)::INTEGER - 5,
    'charakter', floor(random() * 11)::INTEGER - 5)
$$;

CREATE FUNCTION private.condition_for_modifiers(p_modifiers JSONB)
RETURNS TEXT
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT public.collectible_condition_for_modifier_total(
    (p_modifiers ->> 'witterung')::INTEGER + (p_modifiers ->> 'flecken')::INTEGER + (p_modifiers ->> 'ambiente')::INTEGER
    + (p_modifiers ->> 'komfort')::INTEGER + (p_modifiers ->> 'charakter')::INTEGER)
$$;

-- Runs with its owner's rights, as it is the only way in to the two helpers above.
CREATE OR REPLACE FUNCTION public.assign_collectible_condition()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.manual_entry_id IS NOT NULL THEN
      NEW.stat_modifiers := '{"witterung": 0, "flecken": 0, "ambiente": 0, "komfort": 0, "charakter": 0}'::JSONB;
      NEW.collectible_condition := 'editor';
    ELSE
      NEW.stat_modifiers := COALESCE(NEW.stat_modifiers, private.roll_stat_modifiers());
      NEW.collectible_condition := private.condition_for_modifiers(NEW.stat_modifiers);
    END IF;
  ELSIF NEW.stat_modifiers IS DISTINCT FROM OLD.stat_modifiers
    OR NEW.collectible_condition IS DISTINCT FROM OLD.collectible_condition THEN
    RAISE EXCEPTION 'The collectible condition and stat modifiers are assigned once and cannot be changed'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

-- ── Drawing a card, for accounts and guests alike ───────────────
-- Rolls the rarity (78 / 17 / 4 / 1). Standard cards never come up, and motifs outside p_seen come
-- first: duplicates only appear once all are seen. NULL when there is no card to give.
CREATE FUNCTION private.draw_match_card(p_seen UUID[])
RETURNS UUID
LANGUAGE sql
VOLATILE
SET search_path = ''
AS $$
  WITH unlockable AS MATERIALIZED (
    SELECT card.id, card.rarity, card.id = ANY (p_seen) AS seen FROM public.cards AS card
    WHERE card.is_approved AND card.id NOT IN (SELECT private.standard_deck())
  ), pool AS MATERIALIZED (
    SELECT id, rarity FROM unlockable WHERE NOT seen OR NOT EXISTS (SELECT 1 FROM unlockable WHERE NOT seen)
  ), odds AS (
    SELECT rarity, SUM(weight) OVER (ORDER BY rank) AS cumulative, SUM(weight) OVER () AS total
    FROM (VALUES ('common'::public.rarity, 78, 0), ('rare', 17, 1), ('epic', 4, 2), ('legendary', 1, 3)) AS weights(rarity, weight, rank)
    WHERE rarity IN (SELECT rarity FROM pool)
  ), roll AS MATERIALIZED (SELECT random() AS value)
  SELECT id FROM pool
  WHERE rarity = (SELECT odds.rarity FROM odds, roll WHERE odds.cumulative > roll.value * odds.total ORDER BY odds.cumulative LIMIT 1)
  ORDER BY random() LIMIT 1
$$;

-- One copy in the shape of the app's Card type.
CREATE FUNCTION private.match_card_json(p_card_id UUID, p_modifiers JSONB, p_condition TEXT)
RETURNS JSONB
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'id', card.id, 'name', card.name, 'description', card.description, 'rarity', card.rarity,
    'image_url', card.image_url, 'location', card.location, 'city', card.city, 'country', card.country,
    'stats', jsonb_build_object('witterung', card.stat_witterung, 'flecken', card.stat_flecken,
      'ambiente', card.stat_ambiente, 'komfort', card.stat_komfort, 'charakter', card.stat_charakter),
    'collectible_condition', p_condition, 'stat_modifiers', p_modifiers,
    'photographer_id', card.photographer_id,
    'photographer_username', COALESCE(card.photographer_username,
      (SELECT username FROM public.profiles WHERE id = card.photographer_id), 'Unbekannt'),
    'created_at', card.created_at, 'is_approved', TRUE, 'report_count', 0, 'attributes', '[]'::JSONB)
  FROM public.cards AS card WHERE card.id = p_card_id
$$;

-- Gives the account one card and returns it. With p_guest_card it is that copy, unchanged; otherwise a
-- new one is drawn. NULL when there is no card to give.
DROP FUNCTION private.grant_match_card(UUID);
CREATE FUNCTION private.grant_match_card(p_user_id UUID, p_guest_card JSONB DEFAULT NULL)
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
    THEN (SELECT private.draw_match_card(ARRAY(SELECT card_id FROM public.user_cards WHERE user_id = p_user_id)))
    ELSE (p_guest_card->>'id')::UUID END
  RETURNING * INTO v_copy;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  UPDATE public.profiles SET cards_collected = cards_collected + 1 WHERE id = p_user_id;
  RETURN private.match_card_json(v_copy.card_id, v_copy.stat_modifiers, v_copy.collectible_condition);
END;
$$;

-- Rolls the cards of one game for a guest. p_seen: motifs this guest has opened before.
CREATE FUNCTION private.draw_guest_cards(p_count INTEGER, p_seen UUID[])
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cards JSONB := '[]';
  v_seen UUID[] := p_seen;
  v_id UUID;
  v_modifiers JSONB;
BEGIN
  FOR i IN 1..p_count LOOP
    v_id := private.draw_match_card(v_seen);
    EXIT WHEN v_id IS NULL;
    v_seen := v_seen || v_id;
    v_modifiers := private.roll_stat_modifiers();
    v_cards := v_cards || jsonb_build_array(private.match_card_json(v_id, v_modifiers, private.condition_for_modifiers(v_modifiers)));
  END LOOP;
  RETURN v_cards;
END;
$$;

REVOKE ALL ON FUNCTION
  private.roll_stat_modifiers(), private.condition_for_modifiers(JSONB), private.draw_match_card(UUID[]),
  private.match_card_json(UUID, JSONB, TEXT), private.grant_match_card(UUID, JSONB), private.draw_guest_cards(INTEGER, UUID[])
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.grant_match_card(UUID, JSONB), private.draw_guest_cards(INTEGER, UUID[]) TO service_role;

-- ── Opening as a guest ──────────────────────────────────────────
-- Returns {cards}, the same ones when the guest asks again; NULL when there is nothing to open or the
-- game is already on an account.
CREATE FUNCTION public.open_guest_reward(p_game_id UUID, p_player_id UUID, p_token_hash TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_reward public.game_rewards%ROWTYPE;
BEGIN
  -- One game after the other for this browser, so no motif is drawn twice.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_token_hash, 0));
  SELECT * INTO v_reward FROM public.game_rewards
  WHERE game_id = p_game_id AND player_id = p_player_id AND token_hash = p_token_hash AND credited_at IS NULL
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF v_reward.cards IS NULL THEN
    v_reward.cards := private.draw_guest_cards(v_reward.card_count, ARRAY(
      SELECT (card->>'id')::UUID FROM public.game_rewards AS earlier, jsonb_array_elements(earlier.cards) AS card
      WHERE earlier.token_hash = p_token_hash AND earlier.credited_at IS NULL AND earlier.cards IS NOT NULL));
    UPDATE public.game_rewards SET cards = v_reward.cards WHERE game_id = p_game_id AND player_id = p_player_id;
  END IF;
  RETURN jsonb_build_object('cards', v_reward.cards);
END;
$$;

REVOKE ALL ON FUNCTION public.open_guest_reward(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.open_guest_reward(UUID, UUID, TEXT) TO service_role;

-- As before, but cards a guest has already opened move to the account instead of being drawn anew.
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

  IF v_reward.cards IS NULL THEN
    FOR i IN 1..v_reward.card_count LOOP
      v_card := private.grant_match_card(p_user_id);
      EXIT WHEN v_card IS NULL;
      v_cards := v_cards || jsonb_build_array(v_card);
    END LOOP;
  ELSE
    FOR i IN 0..jsonb_array_length(v_reward.cards) - 1 LOOP
      -- NULL: the motif was deleted meanwhile.
      v_card := private.grant_match_card(p_user_id, v_reward.cards->i);
      CONTINUE WHEN v_card IS NULL;
      v_cards := v_cards || jsonb_build_array(v_card);
    END LOOP;
  END IF;
  UPDATE public.game_rewards SET cards = v_cards WHERE game_id = p_game_id AND player_id = p_player_id;
  RETURN jsonb_build_object('cards', v_cards, 'card', v_cards->0);
END;
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
