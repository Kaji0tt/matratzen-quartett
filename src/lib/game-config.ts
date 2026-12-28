/** Rules of a multiplayer game. Pure data with relative imports only, shared by the browser and the `game` edge function (Deno). */

/** Cards in every player's deck: what one of two players gets dealt. `save_deck` in the database enforces it as the upper limit. */
export const DECK_SIZE = 12

export const MAX_ROUNDS = 40

/** Cards a finished game brings. Several winners share the first place. */
export const MATCH_CARDS = { win: 3, draw: 2, loss: 1 } as const

export function cardsForMatch(winners: readonly string[], playerId: string): number {
  if (!winners.includes(playerId)) return MATCH_CARDS.loss
  return winners.length > 1 ? MATCH_CARDS.draw : MATCH_CARDS.win
}
