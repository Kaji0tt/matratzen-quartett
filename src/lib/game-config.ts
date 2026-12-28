/** Rules of a multiplayer game. Pure data with relative imports only, shared by the browser and the `game` edge function (Deno). */

/** Cards in every player's deck: what one of two players gets dealt. `save_deck` in the database enforces it as the upper limit. */
export const DECK_SIZE = 12

/** Tricks it takes to win one game. */
export const TARGET_TRICKS = 16

/** A match is a best of seven: whoever wins four games first wins it, and it never takes more than seven. */
export const MATCH_GAMES = 7
export const MATCH_WINS = 4

/** Cards a finished match brings. Several winners share the first place. */
export const MATCH_CARDS = { win: 3, draw: 2, loss: 1 } as const

export function cardsForMatch(winners: readonly string[], playerId: string): number {
  if (!winners.includes(playerId)) return MATCH_CARDS.loss
  return winners.length > 1 ? MATCH_CARDS.draw : MATCH_CARDS.win
}
