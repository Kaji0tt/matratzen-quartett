/**
 * How close a player is to being knocked out. Whoever has no cards left is out, in every
 * mode except "Handkarten", where cards only leave the hand and nobody is knocked out early.
 */
export type Survival = 'safe' | 'warning' | 'critical' | 'out'

/** With this many cards or fewer, a player is marked as about to be knocked out. */
export const CRITICAL_CARDS = 2

/** Cards everyone started with. All cards stay in play: in the piles or in the pot. */
export function startingCards(counts: Record<string, number>, pot: number, seats: number): number {
  const total = Object.values(counts).reduce((sum, count) => sum + count, pot)
  return Math.max(1, Math.round(total / Math.max(1, seats)))
}

export function survivalOf(cards: number, start: number): Survival {
  if (cards <= 0) return 'out'
  if (cards <= CRITICAL_CARDS) return 'critical'
  return cards <= start / 2 ? 'warning' : 'safe'
}
