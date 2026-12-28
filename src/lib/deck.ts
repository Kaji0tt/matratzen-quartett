/**
 * Deck rules shared by the browser and the `game` edge function (relative imports only),
 * so the lobby shows exactly the cards the server will deal.
 *
 * Everyone plays with the standard deck. Own cards take the places of its weakest cards.
 */
import { applyCardStatModifiers } from './card-condition.ts'
import { DECK_SIZE } from './game-config.ts'
import type { Card } from '../types/index.ts'

/** Cards everyone gets dealt: the full deck for two players, fewer with three or four. */
export function cardsPerPlayer(players: number): number {
  return Math.floor(DECK_SIZE * 2 / Math.max(2, players))
}

/** Average of the five values this copy plays with. */
export function cardStrength(card: Pick<Card, 'stats' | 'stat_modifiers'>): number {
  const values = Object.values(applyCardStatModifiers(card.stats, card.stat_modifiers))
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

export function byStrength(a: Card, b: Card): number {
  return cardStrength(b) - cardStrength(a) || (a.id < b.id ? -1 : 1)
}

/**
 * The cards everyone has: the oldest approved common ones, so new finds never change it. Only a tiny
 * catalogue is filled up with others. `private.standard_deck` in the database picks the same common cards.
 */
export function standardDeck(catalogue: readonly Card[]): Card[] {
  const oldest = catalogue.filter((card) => card.rarity !== 'legendary')
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || (a.id < b.id ? -1 : 1))
  return [...oldest.filter((card) => card.rarity === 'common'), ...oldest.filter((card) => card.rarity !== 'common')].slice(0, DECK_SIZE)
}

/** The deck that plays: own cards first, then the standard deck, each strongest first. No motif repeats. */
export function buildDeck(own: readonly Card[], standard: readonly Card[], count = DECK_SIZE): { own: Card[]; standard: Card[] } {
  const fixed = new Set(standard.map((card) => card.id))
  const mine = [...new Map(own.filter((card) => !fixed.has(card.id)).map((card) => [card.id, card])).values()].sort(byStrength).slice(0, count)
  return { own: mine, standard: [...standard].sort(byStrength).slice(0, count - mine.length) }
}
