/**
 * Deck rules shared by the browser and the `game` edge function (relative imports only),
 * so the lobby shows exactly the cards the server will deal.
 */
import { applyCardStatModifiers } from './card-condition.ts'
import { MODES, type ModeId } from './game-config.ts'
import type { Card } from '../types/index.ts'

/** Chance per card that a random deck contains an epic one. Legendary cards never appear in it. */
export const RANDOM_EPIC_CHANCE = 0.01

/** Cards everyone gets dealt: the full deck for two players, fewer with three or four. */
export function cardsPerPlayer(mode: ModeId, players: number): number {
  return Math.floor(MODES[mode].deckSize / Math.max(2, players))
}

/** Average of the five values this copy plays with. */
export function cardStrength(card: Pick<Card, 'stats' | 'stat_modifiers'>): number {
  const values = Object.values(applyCardStatModifiers(card.stats, card.stat_modifiers))
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

export function byStrength(a: Card, b: Card): number {
  return cardStrength(b) - cardStrength(a) || (a.id < b.id ? -1 : 1)
}

/** The cards of a deck that play when only `count` fit: the player's choice first, then the strongest. */
export function pickLineup(deck: Card[], chosen: string[], count: number): Card[] {
  const sorted = [...deck].sort(byStrength)
  return [...sorted.filter((card) => chosen.includes(card.id)), ...sorted.filter((card) => !chosen.includes(card.id))].slice(0, count)
}
