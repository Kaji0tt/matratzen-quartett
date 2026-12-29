/** Five own copies for one new card. `exchange_cards` in the database enforces the rules. Relative imports only, for the tests. */
import { getCopyKind, getModifierTotal, type CardStatModifiers, type CollectionCopy } from './card-condition.ts'
import type { Card, Rarity } from '../types/index.ts'

export const EXCHANGE_COUNT = 5

export interface ExchangeCopy {
  /** Id of the copy, not of the motif. */
  id: string
  card: Card
  /** A copy of the same motif that is at least as good stays in the collection. */
  spare: boolean
}

type OwnedCopy = CollectionCopy & { id: string; stat_modifiers: CardStatModifiers }

const RARITY_RANK: Record<Rarity, number> = { common: 0, rare: 1, epic: 2, legendary: 3 }

/** Every copy that may be exchanged: spare ones first, then the most common, then the weakest. */
export function exchangeableCopies(cards: readonly Card[], copies: readonly OwnedCopy[]): ExchangeCopy[] {
  return cards.flatMap((card) => {
    // The first one is the copy that plays in decks, see `playableCards`.
    const owned = copies.filter((copy) => copy.card_id === card.id)
      .sort((a, b) => getModifierTotal(b.stat_modifiers) - getModifierTotal(a.stat_modifiers))
    return owned.flatMap((copy, index) => getCopyKind(copy, card.photographer_id) ? [] : [{
      id: copy.id,
      card: { ...card, collectible_condition: copy.collectible_condition, stat_modifiers: copy.stat_modifiers, copy_kind: undefined },
      spare: index > 0,
    }])
  }).sort((a, b) => Number(b.spare) - Number(a.spare)
    || RARITY_RANK[a.card.rarity] - RARITY_RANK[b.card.rarity]
    || getModifierTotal(a.card.stat_modifiers!) - getModifierTotal(b.card.stat_modifiers!)
    || (a.id < b.id ? -1 : 1))
}

/** Motifs that would disappear from the collection completely with these copies. */
export function lostMotifs(copies: readonly Pick<OwnedCopy, 'id' | 'card_id'>[], chosen: readonly string[]): string[] {
  const kept = new Set(copies.filter((copy) => !chosen.includes(copy.id)).map((copy) => copy.card_id))
  return [...new Set(copies.filter((copy) => chosen.includes(copy.id) && !kept.has(copy.card_id)).map((copy) => copy.card_id))]
}
