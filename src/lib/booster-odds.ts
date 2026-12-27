/** What a booster pack drops. Relative imports only, so tests can load it without the app. */
import type { BoosterPack, Rarity } from '../types/index.ts'

export const RARITY_ORDER: readonly Rarity[] = ['common', 'rare', 'epic', 'legendary']

/** Lowest rarity of a pack's first card. `open_booster` in the database decides this by name in the same way. */
export function guaranteedRarity(pack: Pick<BoosterPack, 'name'>): Rarity {
  const name = pack.name.toLowerCase()
  return name.includes('mega') ? 'rare' : name.includes('legendary') ? 'epic' : 'common'
}

/** Chance of each rarity for one card, 0–1. With `min`, only rarities from there on can come up. */
export function cardOdds(weights: BoosterPack['rarity_weights'], min: Rarity = 'common'): Record<Rarity, number> {
  const from = RARITY_ORDER.indexOf(min)
  const total = RARITY_ORDER.slice(from).reduce((sum, rarity) => sum + weights[rarity], 0)
  return Object.fromEntries(RARITY_ORDER.map((rarity, rank) =>
    [rarity, rank < from || total <= 0 ? 0 : weights[rarity] / total])) as Record<Rarity, number>
}

/** Chance that a pack holds at least one card of this rarity, 0–1. */
export function packOdds(pack: Pick<BoosterPack, 'name' | 'card_count' | 'rarity_weights'>, rarity: Rarity): number {
  const first = cardOdds(pack.rarity_weights, guaranteedRarity(pack))[rarity]
  const other = cardOdds(pack.rarity_weights)[rarity]
  return 1 - (1 - first) * (1 - other) ** (pack.card_count - 1)
}

export function formatOdds(chance: number, digits = 1): string {
  return `${(chance * 100).toLocaleString('de-DE', { maximumFractionDigits: digits })} %`
}
