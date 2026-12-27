-- Three packs (5, 7 and 10 cards). The drop weights stay as they are.
UPDATE public.booster_packs SET card_count = 5, price_coins = 100 WHERE name = 'Standard Pack';
UPDATE public.booster_packs SET card_count = 7, price_coins = 225,
  description = '7 Karten mit erhöhten Chancen auf seltene Karten.' WHERE name = 'Premium Pack';
UPDATE public.booster_packs SET card_count = 10, price_coins = 350 WHERE name = 'Mega Pack';
-- Kept for the purchase history, but no longer for sale.
UPDATE public.booster_packs SET is_available = FALSE WHERE name = 'Legendary Pack';

UPDATE public.cards SET rarity = 'common' WHERE name = 'Der Matrose' AND rarity = 'rare';
UPDATE public.cards SET rarity = 'rare' WHERE name IN ('Handwerkertraum', 'Kiez-Studio') AND rarity = 'epic';
