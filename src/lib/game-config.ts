/** Rules of a multiplayer game. Pure data with relative imports only, shared by the browser and the `game` edge function (Deno). */

/** Cards in every player's deck: what one of two players gets dealt. `save_deck` in the database enforces it as the upper limit. */
export const DECK_SIZE = 12

/** What the host sets in the lobby. */
export interface MatchRules {
  /** Length of a match in games: whoever wins more than half of them first wins it, and it never takes more. */
  bestOf: number
  /** Tricks it takes to win one game. */
  targetTricks: number
  /** After this many rounds a game ends, and most tricks win. */
  roundLimit: number
}
export const BEST_OF_OPTIONS: readonly number[] = [3, 5, 7]
export const TARGET_TRICKS_OPTIONS: readonly number[] = [8, 12, 16]
export const ROUND_LIMIT_OPTIONS: readonly number[] = [20, 30, 40]
export const DEFAULT_RULES: MatchRules = { bestOf: 7, targetTricks: 16, roundLimit: 30 }

export function winsNeeded(bestOf: number): number {
  return Math.floor(bestOf / 2) + 1
}

/** Fills in what is missing or unknown, e.g. in rooms opened before a rule existed. */
export function readRules(value: unknown, fallback: MatchRules = DEFAULT_RULES): MatchRules {
  const { bestOf, targetTricks, roundLimit } = (value ?? {}) as Partial<Record<keyof MatchRules, unknown>>
  return {
    bestOf: BEST_OF_OPTIONS.find((option) => option === bestOf) ?? fallback.bestOf,
    targetTricks: TARGET_TRICKS_OPTIONS.find((option) => option === targetTricks) ?? fallback.targetTricks,
    roundLimit: ROUND_LIMIT_OPTIONS.find((option) => option === roundLimit) ?? fallback.roundLimit,
  }
}

/** Cards a finished match brings. Several winners share the first place. */
export const MATCH_CARDS = { win: 3, draw: 2, loss: 1 } as const

export function cardsForMatch(winners: readonly string[], playerId: string): number {
  if (!winners.includes(playerId)) return MATCH_CARDS.loss
  return winners.length > 1 ? MATCH_CARDS.draw : MATCH_CARDS.win
}
