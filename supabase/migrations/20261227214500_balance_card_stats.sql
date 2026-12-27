-- Card values follow their rarity: ranges for the highest value and for the total.
-- `src/lib/card-balance.ts` holds the same ranges and calculated the values below.
BEGIN;
SET LOCAL lock_timeout = '5s';

-- The values before this migration, to look them up or bring them back.
CREATE TABLE private.card_stats_before_balancing AS
SELECT id AS card_id, name, rarity, stat_witterung, stat_flecken, stat_ambiente, stat_komfort, stat_charakter, now() AS saved_at
FROM public.cards;
ALTER TABLE private.card_stats_before_balancing ADD PRIMARY KEY (card_id);
ALTER TABLE private.card_stats_before_balancing ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.card_stats_before_balancing FROM PUBLIC, anon, authenticated;

-- Order: witterung, flecken, ambiente, komfort, charakter. A card that was edited in the meantime no longer matches
-- its old values; then the check at the end stops the whole migration instead of overwriting the edit.
WITH balanced (name, rarity, before, after) AS (
  VALUES
    ('Das Kellernest', 'common'::public.rarity, ARRAY[5,20,55,90,35], ARRAY[6,25,65,70,44]),
    ('Das versteckte Pärchen', 'common'::public.rarity, ARRAY[20,6,28,83,24], ARRAY[36,11,50,70,43]),
    ('Die normale Matratze', 'common'::public.rarity, ARRAY[56,67,73,65,39], ARRAY[41,49,70,47,28]),
    ('DIVA', 'common'::public.rarity, ARRAY[56,75,36,65,40], ARRAY[47,70,30,54,34]),
    ('Doppeldecker', 'common'::public.rarity, ARRAY[29,22,36,100,50], ARRAY[30,22,37,70,51]),
    ('Einsteigerexemplar', 'common'::public.rarity, ARRAY[24,23,79,86,30], ARRAY[28,27,65,70,36]),
    ('Hinterhof-Hideout', 'common'::public.rarity, ARRAY[12,23,57,69,33], ARRAY[14,26,64,69,37]),
    ('Linie 404: Schlafplatz nicht gefunden', 'common'::public.rarity, ARRAY[19,27,45,66,33], ARRAY[22,32,52,66,38]),
    ('Matratze bei Nacht', 'common'::public.rarity, ARRAY[10,15,65,85,25], ARRAY[15,22,65,70,38]),
    ('Matratze mit Migrationshintergrund', 'common'::public.rarity, ARRAY[43,60,37,62,36], ARRAY[42,59,36,62,36]),
    ('Münchner Wohlstandsobjekt', 'common'::public.rarity, ARRAY[1,16,69,100,30], ARRAY[2,25,65,70,48]),
    ('Nachtschattenmatratze', 'common'::public.rarity, ARRAY[31,57,29,71,37], ARRAY[31,57,29,70,37]),
    ('Schaum-Sonderanfertigung', 'common'::public.rarity, ARRAY[33,35,55,88,73], ARRAY[28,30,46,70,61]),
    ('Das DIY-Set', 'rare'::public.rarity, ARRAY[30,69,19,67,85], ARRAY[27,62,17,60,84]),
    ('Das Problem im Stadtbild', 'rare'::public.rarity, ARRAY[85,70,55,35,25], ARRAY[84,63,49,31,23]),
    ('Der Familienstart', 'rare'::public.rarity, ARRAY[30,44,64,71,91], ARRAY[24,35,51,56,84]),
    ('Der Matrose', 'common'::public.rarity, ARRAY[10,10,35,55,60], ARRAY[17,16,58,59,60]),
    ('Familienbett am Arbeitsamt', 'rare'::public.rarity, ARRAY[6,19,54,100,77], ARRAY[6,20,56,84,74]),
    ('Flotter Dreier', 'rare'::public.rarity, ARRAY[46,73,5,66,70], ARRAY[43,75,5,62,65]),
    ('Vorstadt Idyll', 'rare'::public.rarity, ARRAY[38,75,59,75,30], ARRAY[33,75,51,65,26]),
    ('Aussteiger', 'epic'::public.rarity, ARRAY[89,36,71,26,77], ARRAY[89,30,59,22,65]),
    ('Das Glück vom Federkern', 'epic'::public.rarity, ARRAY[90,70,20,1,85], ARRAY[90,73,21,1,80]),
    ('Handwerkertraum', 'rare'::public.rarity, ARRAY[77,94,25,39,62], ARRAY[63,84,20,32,51]),
    ('Jackpot der Straße', 'epic'::public.rarity, ARRAY[40,15,55,85,85], ARRAY[36,14,50,88,77]),
    ('Kiez-Studio', 'rare'::public.rarity, ARRAY[15,25,73,77,85], ARRAY[13,22,64,67,84]),
    ('Sommer Oase mit Meerblick', 'epic'::public.rarity, ARRAY[85,60,75,25,35], ARRAY[88,54,68,23,32]),
    ('Grandmasters Mattress', 'legendary'::public.rarity, ARRAY[78,55,20,30,95], ARRAY[77,54,20,29,100]),
    ('Komfort Urtyp', 'legendary'::public.rarity, ARRAY[100,75,65,0,60], ARRAY[100,67,58,1,54]),
    ('L''Original', 'legendary'::public.rarity, ARRAY[69,72,70,19,70], ARRAY[55,100,55,15,55])
), changed AS (
  UPDATE public.cards AS card SET
    stat_witterung = balanced.after[1], stat_flecken = balanced.after[2], stat_ambiente = balanced.after[3],
    stat_komfort = balanced.after[4], stat_charakter = balanced.after[5]
  FROM balanced
  WHERE card.name = balanced.name AND card.rarity = balanced.rarity
    AND ARRAY[card.stat_witterung, card.stat_flecken, card.stat_ambiente, card.stat_komfort, card.stat_charakter] = balanced.before
  RETURNING card.id
)
-- An editor that is still open must reload before it can save.
UPDATE public.manual_card_entries AS entry SET revision = revision + 1, updated_at = clock_timestamp()
FROM changed WHERE entry.card_id = changed.id;

CREATE FUNCTION private.check_card_balance(p_rarity public.rarity, p_stats INTEGER[])
RETURNS VOID LANGUAGE plpgsql IMMUTABLE SET search_path = ''
AS $$
DECLARE
  v_peak INTEGER := (SELECT max(value) FROM unnest(p_stats) AS value);
  v_total INTEGER := (SELECT sum(value) FROM unnest(p_stats) AS value);
  v_ok BOOLEAN := CASE p_rarity
    WHEN 'common' THEN v_peak BETWEEN 55 AND 70 AND v_total BETWEEN 210 AND 235
    WHEN 'rare' THEN v_peak BETWEEN 75 AND 84 AND v_total BETWEEN 230 AND 250
    WHEN 'epic' THEN v_peak BETWEEN 88 AND 94 AND v_total BETWEEN 245 AND 265
    WHEN 'legendary' THEN v_peak = 100 AND v_total BETWEEN 260 AND 280
  END;
BEGIN
  IF NOT coalesce(v_ok, FALSE) THEN
    RAISE EXCEPTION 'Balancing: Die Werte passen nicht zur Seltenheit (höchster Wert %, Summe %)', v_peak, v_total
      USING ERRCODE = '22023';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.check_card_balance(public.rarity, INTEGER[]) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.enforce_card_balance()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM private.check_card_balance(NEW.rarity,
    ARRAY[NEW.stat_witterung, NEW.stat_flecken, NEW.stat_ambiente, NEW.stat_komfort, NEW.stat_charakter]);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.enforce_card_balance() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER enforce_card_balance
  BEFORE INSERT OR UPDATE OF rarity, stat_witterung, stat_flecken, stat_ambiente, stat_komfort, stat_charakter ON public.cards
  FOR EACH ROW EXECUTE FUNCTION private.enforce_card_balance();

-- Checked again before publishing starts, because a submission in "publishing" cannot be edited any more.
CREATE FUNCTION private.enforce_submission_balance()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM private.check_card_balance(NEW.rarity, ARRAY(SELECT value::INTEGER FROM jsonb_each_text(NEW.final_stats)));
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.enforce_submission_balance() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER enforce_submission_balance
  BEFORE UPDATE ON public.card_submissions
  FOR EACH ROW WHEN (NEW.status = 'publishing' AND OLD.status IS DISTINCT FROM 'publishing')
  EXECUTE FUNCTION private.enforce_submission_balance();

DO $$ BEGIN
  PERFORM private.check_card_balance(rarity, ARRAY[stat_witterung, stat_flecken, stat_ambiente, stat_komfort, stat_charakter])
  FROM public.cards;
END $$;
COMMIT;
