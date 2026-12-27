-- Card trading: list a copy, buy it for coins, or offer own copies and coins for it.
-- Every change goes through the functions below. They lock the profiles of both players
-- first (in id order), so two trades can never move the same card or the same coins twice.
BEGIN;

-- Until now the browser could write these tables directly.
DROP POLICY "Sender can create offers" ON public.trade_offers;
DROP POLICY "Participants can update offers" ON public.trade_offers;
REVOKE ALL ON public.trade_offers, public.trade_offer_cards FROM anon, authenticated;
GRANT SELECT ON public.trade_offers, public.trade_offer_cards TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.user_cards FROM anon, authenticated;
GRANT UPDATE (is_favorite) ON public.user_cards TO authenticated;

CREATE POLICY "Trade participants can view offered cards" ON public.trade_offer_cards FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.trade_offers AS offer WHERE offer.id = trade_offer_id
    AND (SELECT auth.uid()) IN (offer.sender_id, offer.receiver_id)));
CREATE POLICY "Copies in own open offers are visible" ON public.user_cards FOR SELECT TO authenticated
  USING (id IN (
    SELECT entry.user_card_id FROM public.trade_offer_cards AS entry
    JOIN public.trade_offers AS offer ON offer.id = entry.trade_offer_id
    WHERE offer.status = 'pending' AND (SELECT auth.uid()) IN (offer.sender_id, offer.receiver_id)
  ));

CREATE INDEX idx_toc_user_card ON public.trade_offer_cards (user_card_id);

ALTER TABLE public.user_cards ADD CONSTRAINT user_cards_trade_price_valid
  CHECK (trade_price IS NULL OR (is_for_trade AND trade_price BETWEEN 1 AND 100000));
ALTER TABLE public.trade_offers ADD CONSTRAINT trade_offers_valid
  CHECK (sender_id <> receiver_id AND offered_coins BETWEEN 0 AND 100000 AND requested_coins = 0);

CREATE TABLE public.card_trades (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id     UUID UNIQUE REFERENCES public.trade_offers(id) ON DELETE SET NULL,
  seller_id    UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  buyer_id     UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  copy_id      UUID NOT NULL,
  paid_copies  UUID[] NOT NULL DEFAULT '{}',
  paid_coins   INTEGER NOT NULL CHECK (paid_coins >= 0),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.card_trades IS 'Audit log of completed trades. Written only by buy_card and answer_trade_offer.';
CREATE INDEX card_trades_seller_idx ON public.card_trades (seller_id);
CREATE INDEX card_trades_buyer_idx ON public.card_trades (buyer_id);
ALTER TABLE public.card_trades ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.card_trades FROM anon, authenticated;
GRANT SELECT ON public.card_trades TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.card_trades TO service_role;
CREATE POLICY "Players view own trades" ON public.card_trades FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) IN (seller_id, buyer_id));

-- Locks the caller and, if given, the other player.
CREATE FUNCTION private.lock_traders(p_other UUID DEFAULT NULL)
RETURNS UUID LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_user UUID := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Bitte melde dich an, um Karten zu handeln.' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.profiles WHERE id IN (v_user, p_other) ORDER BY id FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_user AND NOT is_banned) THEN
    RAISE EXCEPTION 'Dein Profil kann gerade nicht handeln.' USING ERRCODE = '42501';
  END IF;
  RETURN v_user;
END;
$$;

CREATE FUNCTION private.is_banned(p_user UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT coalesce((SELECT is_banned FROM public.profiles WHERE id = p_user), TRUE);
$$;

-- Raises unless all copies belong to the user, may be traded and are not part of an open offer.
CREATE FUNCTION private.check_tradable(p_user UUID, p_copies UUID[])
RETURNS VOID LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (SELECT count(*) FROM public.user_cards WHERE id = ANY (p_copies) AND user_id = p_user) <> cardinality(p_copies) THEN
    RAISE EXCEPTION 'Mindestens eine dieser Karten gehört dir nicht mehr.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.user_cards AS copy JOIN public.cards AS card ON card.id = copy.card_id
    WHERE copy.id = ANY (p_copies) AND (NOT card.is_approved OR copy.manual_entry_id IS NOT NULL
      OR (copy.acquisition_type = 'gift' AND card.photographer_id = p_user))
  ) THEN
    RAISE EXCEPTION 'Editor- und Creator-Karten lassen sich nicht handeln.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.trade_offer_cards AS entry JOIN public.trade_offers AS offer ON offer.id = entry.trade_offer_id
    WHERE entry.user_card_id = ANY (p_copies) AND entry.side = 'offered'
      AND offer.status = 'pending' AND offer.expires_at > now()
  ) THEN
    RAISE EXCEPTION 'Mindestens eine dieser Karten steckt schon in einem offenen Tauschangebot.' USING ERRCODE = '22023';
  END IF;
END;
$$;

-- Closes the open offers for a listed copy that is gone and tells their senders.
CREATE FUNCTION private.close_offers_for(p_copy UUID)
RETURNS VOID LANGUAGE sql SET search_path = '' AS $$
  WITH closed AS (
    UPDATE public.trade_offers AS offer SET status = 'cancelled'
    WHERE offer.status = 'pending' AND EXISTS (
      SELECT 1 FROM public.trade_offer_cards AS entry
      WHERE entry.trade_offer_id = offer.id AND entry.side = 'requested' AND entry.user_card_id = p_copy)
    RETURNING offer.id, offer.sender_id, offer.expires_at
  )
  INSERT INTO public.notifications (user_id, type, title, message, data)
  SELECT closed.sender_id, 'trade_declined', 'Angebot hinfällig',
    format('„%s“ ist nicht mehr zu haben. Deine angebotenen Karten sind wieder frei.', card.name),
    jsonb_build_object('trade_offer_id', closed.id)
  FROM closed, public.user_cards AS copy JOIN public.cards AS card ON card.id = copy.card_id
  WHERE copy.id = p_copy AND closed.expires_at > now();
$$;

CREATE FUNCTION private.move_copies(p_copies UUID[], p_to UUID)
RETURNS VOID LANGUAGE sql SET search_path = '' AS $$
  UPDATE public.user_cards SET user_id = p_to, acquired_at = now(), acquisition_type = 'trade',
    is_for_trade = FALSE, trade_price = NULL, is_favorite = FALSE
  WHERE id = ANY (p_copies);
$$;

REVOKE ALL ON FUNCTION private.lock_traders(UUID), private.is_banned(UUID), private.check_tradable(UUID, UUID[]),
  private.close_offers_for(UUID), private.move_copies(UUID[], UUID) FROM PUBLIC, anon, authenticated;

-- Puts a copy on the market or changes its price. Without a price it is only open to offers.
CREATE FUNCTION public.list_card(p_copy_id UUID, p_price INTEGER DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_user UUID := private.lock_traders();
BEGIN
  IF p_price IS NOT NULL AND p_price NOT BETWEEN 1 AND 100000 THEN
    RAISE EXCEPTION 'Der Preis muss zwischen 1 und 100.000 Münzen liegen.' USING ERRCODE = '22023';
  END IF;
  PERFORM private.check_tradable(v_user, ARRAY[p_copy_id]);
  UPDATE public.user_cards SET is_for_trade = TRUE, trade_price = p_price WHERE id = p_copy_id;
END;
$$;

CREATE FUNCTION public.unlist_card(p_copy_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_user UUID := private.lock_traders();
BEGIN
  UPDATE public.user_cards SET is_for_trade = FALSE, trade_price = NULL
  WHERE id = p_copy_id AND user_id = v_user;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Diese Karte gehört dir nicht mehr.' USING ERRCODE = '22023';
  END IF;
  PERFORM private.close_offers_for(p_copy_id);
END;
$$;

-- p_price is the price the buyer saw, so a price change in between never costs more.
CREATE FUNCTION public.buy_card(p_copy_id UUID, p_price INTEGER)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_user UUID;
  v_seller UUID;
  v_price INTEGER;
  v_name TEXT;
BEGIN
  SELECT user_id INTO v_seller FROM public.user_cards WHERE id = p_copy_id;
  v_user := private.lock_traders(v_seller);
  IF v_seller = v_user THEN
    RAISE EXCEPTION 'Diese Karte gehört dir bereits.' USING ERRCODE = '22023';
  END IF;
  SELECT copy.trade_price, card.name INTO v_price, v_name
  FROM public.user_cards AS copy JOIN public.cards AS card ON card.id = copy.card_id
  WHERE copy.id = p_copy_id AND copy.user_id = v_seller AND copy.is_for_trade AND copy.trade_price IS NOT NULL;
  IF NOT FOUND OR private.is_banned(v_seller) THEN
    RAISE EXCEPTION 'Diese Karte ist nicht mehr zu kaufen.' USING ERRCODE = '22023';
  END IF;
  IF v_price IS DISTINCT FROM p_price THEN
    RAISE EXCEPTION 'Der Preis hat sich auf % Münzen geändert.', v_price USING ERRCODE = '22023';
  END IF;

  UPDATE public.profiles SET coins = coins - v_price, cards_collected = cards_collected + 1
  WHERE id = v_user AND coins >= v_price;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dafür hast du nicht genug Münzen.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.profiles SET coins = coins + v_price, cards_collected = greatest(cards_collected - 1, 0) WHERE id = v_seller;
  PERFORM private.move_copies(ARRAY[p_copy_id], v_user);
  INSERT INTO public.card_trades (seller_id, buyer_id, copy_id, paid_coins) VALUES (v_seller, v_user, p_copy_id, v_price);

  -- The buyer's own open offer for this card just ends; everyone else is told.
  UPDATE public.trade_offers AS offer SET status = 'cancelled'
  WHERE offer.sender_id = v_user AND offer.status = 'pending' AND EXISTS (
    SELECT 1 FROM public.trade_offer_cards AS entry
    WHERE entry.trade_offer_id = offer.id AND entry.side = 'requested' AND entry.user_card_id = p_copy_id);
  PERFORM private.close_offers_for(p_copy_id);
  INSERT INTO public.notifications (user_id, type, title, message)
  SELECT v_seller, 'trade_accepted', 'Karte verkauft',
    format('%s hat „%s“ für %s Münzen gekauft.', username, v_name, v_price)
  FROM public.profiles WHERE id = v_user;
END;
$$;

-- Offers up to five own copies and/or coins for a listed copy. Coins are only taken when the owner accepts.
CREATE FUNCTION public.make_trade_offer(p_copy_id UUID, p_offered UUID[], p_coins INTEGER DEFAULT 0)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_user UUID;
  v_owner UUID;
  v_offered UUID[] := coalesce(p_offered, '{}');
  v_coins INTEGER := coalesce(p_coins, 0);
  v_name TEXT;
  v_offer UUID;
BEGIN
  SELECT user_id INTO v_owner FROM public.user_cards WHERE id = p_copy_id;
  v_user := private.lock_traders(v_owner);
  IF v_owner = v_user THEN
    RAISE EXCEPTION 'Diese Karte gehört dir bereits.' USING ERRCODE = '22023';
  END IF;
  SELECT card.name INTO v_name FROM public.user_cards AS copy JOIN public.cards AS card ON card.id = copy.card_id
  WHERE copy.id = p_copy_id AND copy.user_id = v_owner AND copy.is_for_trade;
  IF NOT FOUND OR private.is_banned(v_owner) THEN
    RAISE EXCEPTION 'Diese Karte ist nicht mehr zu haben.' USING ERRCODE = '22023';
  END IF;

  IF cardinality(v_offered) > 5 OR (SELECT count(DISTINCT id) FROM unnest(v_offered) AS id) <> cardinality(v_offered) THEN
    RAISE EXCEPTION 'Du kannst bis zu 5 verschiedene Karten anbieten.' USING ERRCODE = '22023';
  END IF;
  IF v_coins NOT BETWEEN 0 AND 100000 OR (v_coins = 0 AND cardinality(v_offered) = 0) THEN
    RAISE EXCEPTION 'Biete mindestens eine Karte oder zwischen 1 und 100.000 Münzen.' USING ERRCODE = '22023';
  END IF;
  IF (SELECT coins FROM public.profiles WHERE id = v_user) < v_coins THEN
    RAISE EXCEPTION 'So viele Münzen hast du nicht.' USING ERRCODE = '22023';
  END IF;
  PERFORM private.check_tradable(v_user, v_offered);
  IF EXISTS (SELECT 1 FROM public.user_cards WHERE id = ANY (v_offered) AND is_for_trade) THEN
    RAISE EXCEPTION 'Eine deiner Karten steht selbst im Markt. Nimm sie dort zuerst heraus.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.trade_offer_cards AS entry JOIN public.trade_offers AS offer ON offer.id = entry.trade_offer_id
    WHERE entry.user_card_id = p_copy_id AND entry.side = 'requested' AND offer.sender_id = v_user
      AND offer.status = 'pending' AND offer.expires_at > now()
  ) THEN
    RAISE EXCEPTION 'Du hast für diese Karte schon ein offenes Angebot.' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.trade_offers WHERE sender_id = v_user AND created_at > now() - INTERVAL '24 hours') >= 20 THEN
    RAISE EXCEPTION 'Mehr als 20 Angebote am Tag gehen nicht.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.trade_offers (sender_id, receiver_id, offered_coins)
  VALUES (v_user, v_owner, v_coins) RETURNING id INTO v_offer;
  INSERT INTO public.trade_offer_cards (trade_offer_id, user_card_id, side)
  SELECT v_offer, id, 'offered' FROM unnest(v_offered) AS id UNION ALL SELECT v_offer, p_copy_id, 'requested';
  INSERT INTO public.notifications (user_id, type, title, message, data)
  SELECT v_owner, 'trade_offer', 'Neues Tauschangebot',
    format('%s hat dir ein Angebot für „%s“ gemacht.', username, v_name), jsonb_build_object('trade_offer_id', v_offer)
  FROM public.profiles WHERE id = v_user;
  RETURN v_offer;
END;
$$;

-- p_status: the receiver answers 'accepted' or 'declined', the sender may set 'cancelled'.
CREATE FUNCTION public.answer_trade_offer(p_offer_id UUID, p_status public.trade_status)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_user UUID := auth.uid();
  v_offer public.trade_offers%ROWTYPE;
  v_wanted UUID;
  v_offered UUID[];
  v_name TEXT;
BEGIN
  SELECT * INTO v_offer FROM public.trade_offers
  WHERE id = p_offer_id AND v_user = CASE WHEN p_status = 'cancelled' THEN sender_id
    WHEN p_status IN ('accepted', 'declined') THEN receiver_id END;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dieses Angebot gibt es nicht.' USING ERRCODE = '42501';
  END IF;
  PERFORM private.lock_traders(CASE WHEN v_user = v_offer.sender_id THEN v_offer.receiver_id ELSE v_offer.sender_id END);
  SELECT * INTO v_offer FROM public.trade_offers WHERE id = p_offer_id FOR UPDATE;
  -- A repeated request after a lost answer.
  IF v_offer.status = p_status THEN RETURN; END IF;
  IF v_offer.status <> 'pending' OR v_offer.expires_at <= now() THEN
    RAISE EXCEPTION 'Dieses Angebot ist nicht mehr offen.' USING ERRCODE = '22023';
  END IF;

  SELECT copy.id, card.name INTO v_wanted, v_name
  FROM public.trade_offer_cards AS entry JOIN public.user_cards AS copy ON copy.id = entry.user_card_id
  JOIN public.cards AS card ON card.id = copy.card_id
  WHERE entry.trade_offer_id = p_offer_id AND entry.side = 'requested'
    AND copy.user_id = v_offer.receiver_id AND copy.is_for_trade;

  IF p_status = 'accepted' THEN
    SELECT coalesce(array_agg(user_card_id), '{}') INTO v_offered
    FROM public.trade_offer_cards WHERE trade_offer_id = p_offer_id AND side = 'offered';
    IF v_wanted IS NULL OR private.is_banned(v_offer.sender_id) OR (
      SELECT count(*) FROM public.user_cards WHERE id = ANY (v_offered) AND user_id = v_offer.sender_id
    ) <> cardinality(v_offered) THEN
      RAISE EXCEPTION 'Dieser Tausch ist nicht mehr möglich.' USING ERRCODE = '22023';
    END IF;
    UPDATE public.profiles SET coins = coins - v_offer.offered_coins,
      cards_collected = greatest(cards_collected + 1 - cardinality(v_offered), 0)
    WHERE id = v_offer.sender_id AND coins >= v_offer.offered_coins;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Die andere Person hat gerade nicht genug Münzen für dieses Angebot.' USING ERRCODE = '22023';
    END IF;
    UPDATE public.profiles SET coins = coins + v_offer.offered_coins,
      cards_collected = greatest(cards_collected - 1 + cardinality(v_offered), 0)
    WHERE id = v_offer.receiver_id;
    PERFORM private.move_copies(ARRAY[v_wanted], v_offer.sender_id);
    PERFORM private.move_copies(v_offered, v_offer.receiver_id);
    INSERT INTO public.card_trades (offer_id, seller_id, buyer_id, copy_id, paid_copies, paid_coins)
    VALUES (p_offer_id, v_offer.receiver_id, v_offer.sender_id, v_wanted, v_offered, v_offer.offered_coins);
  END IF;

  UPDATE public.trade_offers SET status = p_status WHERE id = p_offer_id;
  IF p_status = 'accepted' THEN PERFORM private.close_offers_for(v_wanted); END IF;
  IF p_status <> 'cancelled' THEN
    INSERT INTO public.notifications (user_id, type, title, message, data)
    SELECT v_offer.sender_id,
      (CASE p_status WHEN 'accepted' THEN 'trade_accepted' ELSE 'trade_declined' END)::public.notification_type,
      CASE p_status WHEN 'accepted' THEN 'Tausch angenommen' ELSE 'Tausch abgelehnt' END,
      CASE p_status WHEN 'accepted' THEN format('%s hat angenommen. „%s“ gehört jetzt dir.', username, v_name)
        ELSE format('%s hat dein Angebot für „%s“ abgelehnt.', username, v_name) END,
      jsonb_build_object('trade_offer_id', p_offer_id)
    FROM public.profiles WHERE id = v_user;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.list_card(UUID, INTEGER), public.unlist_card(UUID), public.buy_card(UUID, INTEGER),
  public.make_trade_offer(UUID, UUID[], INTEGER), public.answer_trade_offer(UUID, public.trade_status) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_card(UUID, INTEGER), public.unlist_card(UUID), public.buy_card(UUID, INTEGER),
  public.make_trade_offer(UUID, UUID[], INTEGER), public.answer_trade_offer(UUID, public.trade_status) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
