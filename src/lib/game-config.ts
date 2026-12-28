/** Rules of a multiplayer game. Pure data with relative imports only, shared by the browser and the `game` edge function (Deno). */

/** Cards in every player's deck: what one of two players gets dealt. `save_deck` in the database enforces it as the upper limit. */
export const DECK_SIZE = 12

export const MAX_ROUNDS = 40
