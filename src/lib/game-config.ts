/** Rules of a multiplayer game. Pure data with relative imports only, shared by the browser and the `game` edge function (Deno). */

/** Cards in every player's deck: what one of two players gets dealt. `save_deck` in the database enforces it as the upper limit. */
export const DECK_SIZE = 12

/** Tricks it takes to win a game; the host picks one of these in the lobby. */
export const TARGET_TRICKS = [8, 16, 24] as const
export type TargetTricks = typeof TARGET_TRICKS[number]
export const DEFAULT_TARGET_TRICKS: TargetTricks = 16

export function isTargetTricks(value: unknown): value is TargetTricks {
  return TARGET_TRICKS.some((target) => target === value)
}

/** Cards a finished game brings. Several winners share the first place. */
export const MATCH_CARDS = { win: 3, draw: 2, loss: 1 } as const

export function cardsForMatch(winners: readonly string[], playerId: string): number {
  if (!winners.includes(playerId)) return MATCH_CARDS.loss
  return winners.length > 1 ? MATCH_CARDS.draw : MATCH_CARDS.win
}
