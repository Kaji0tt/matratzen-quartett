-- Chances per card in percent. Bigger packs give more of every higher rarity per coin.
UPDATE public.booster_packs SET weight_common = 78, weight_rare = 17, weight_epic = 4, weight_legendary = 1 WHERE name = 'Standard Pack';
UPDATE public.booster_packs SET weight_common = 61, weight_rare = 28, weight_epic = 8.5, weight_legendary = 2.5 WHERE name = 'Premium Pack';
UPDATE public.booster_packs SET weight_common = 58, weight_rare = 29, weight_epic = 10, weight_legendary = 3 WHERE name = 'Mega Pack';
