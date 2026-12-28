/**
 * Special Actions: names, thresholds and effects on a value. Pure data and arithmetic with relative
 * imports only, shared by the browser and the `game` edge function. The turn order is in `quartett-engine.ts`.
 */
import type { StatKey } from './quartett-engine.ts'

export type SpecialId = 'shield' | 'flip' | 'junk' | 'allin' | 'shot'

export const SPECIAL_IDS: readonly SpecialId[] = ['shield', 'flip', 'junk', 'allin', 'shot']

/** How often the condition has to be met, in a row except for `flip`. */
export const SPECIAL_GOALS: Record<SpecialId, number> = { shield: 3, flip: 3, junk: 3, allin: 3, shot: 5 }
/** "Matratze wenden" counts tricks lost by at least this much to the winning value; they need not be in a row. */
export const WIDE_GAP = 25
/** Bonus of a player's first, second and third "Sperrmüll" of a game. Then it is used up for them. */
export const JUNK_BONUS: readonly number[] = [30, 20, 10]
/** Time for the others to answer an announced value. */
export const REACT_MS = 5_000
/** Everyone sees a played Special Action for this long before the trick goes on. */
export const SPECIAL_SHOW_MS = 1_900
/** Extra reveal time when somebody unlocked something. */
export const UNLOCK_SHOW_MS = 2_000

/** A Special Action played in the running trick. */
export interface PlayedSpecial {
  playerId: string
  special: SpecialId
  /** Epoch ms at which its animation starts. */
  showAt: number
  /** Sperrmüll only. */
  stat?: StatKey
  amount?: number
}

export interface UnlockedSpecial {
  playerId: string
  special: SpecialId
}

/** What a player's next Sperrmüll adds; 0 when they have used it up. Augments can bring more of them. */
export function junkBonus(used: number, bonuses: readonly number[] = JUNK_BONUS): number {
  return bonuses[used] ?? 0
}

/** How many Sperrmüll a player can still play in this game. */
export function junkLeft(used: number, bonuses: readonly number[] = JUNK_BONUS): number {
  return Math.max(0, bonuses.length - used)
}

/** A card's value once its player's Special Action is applied. */
export function boostedValue(value: number, stat: StatKey, played: PlayedSpecial | null | undefined): number {
  if (played?.special === 'shot') return value * 2
  if (played?.special === 'junk' && played.stat === stat) return value + (played.amount ?? 0)
  return value
}

/** Two flipped mattresses lie the right way up again. */
export function isFlipped(played: readonly PlayedSpecial[]): boolean {
  return played.filter((entry) => entry.special === 'flip').length % 2 === 1
}

/** Tricks that whoever wins an All In gets. */
export const ALL_IN_TRICKS = 2

export function isAllIn(played: readonly PlayedSpecial[]): boolean {
  return played.some((entry) => entry.special === 'allin')
}
