/** Recycling rules for the browser. `recycle_cards` in the database enforces them. Relative imports only, for the tests. */
import { getCopyKind, getModifierTotal, type CardStatModifiers, type CollectionCopy } from './card-condition.ts'
import type { Card, Rarity } from '../types/index.ts'

export const RECYCLE_COUNT = 5

/** Coins for five cards. About a quarter of what a booster costs comes back when all of its cards are recycled. */
export const RECYCLE_REWARDS: Record<Rarity, number> = { common: 15, rare: 40, epic: 100, legendary: 300 }

export interface RecyclableCopy {
  /** Id of the copy, not of the motif. */
  id: string
  card: Card
  /** A better copy of the same motif stays in the collection. */
  spare: boolean
}

type OwnedCopy = CollectionCopy & { id: string; stat_modifiers: CardStatModifiers }

/** Every copy that may be recycled, spare ones first and the weakest of them at the top. */
export function recyclableCopies(cards: Card[], copies: OwnedCopy[]): RecyclableCopy[] {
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
    || getModifierTotal(a.card.stat_modifiers!) - getModifierTotal(b.card.stat_modifiers!)
    || (a.id < b.id ? -1 : 1))
}

/** Motifs that would disappear from the collection completely with these copies. */
export function lostMotifs(copies: Pick<CollectionCopy, 'id' | 'card_id'>[], chosen: readonly string[]): string[] {
  const kept = new Set(copies.filter((copy) => !chosen.includes(copy.id!)).map((copy) => copy.card_id))
  return [...new Set(copies.filter((copy) => chosen.includes(copy.id!) && !kept.has(copy.card_id)).map((copy) => copy.card_id))]
}
