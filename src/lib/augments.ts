/**
 * Augments: permanent advantages players pick between the games of a match. Pure data and arithmetic with
 * relative imports only, shared by the browser and the `game` edge function. The match itself is in `quartett-engine.ts`.
 */
import type { CardStats } from '../types/index.ts'
import type { StatKey } from './quartett-engine.ts'
import { JUNK_BONUS, SPECIAL_GOALS, WIDE_GAP } from './specials.ts'

export type AugmentId =
  | 'fresh' | 'favorite' | 'lastsheet' | 'xray' | 'lightweight' | 'junkplus'
  | 'memory' | 'blackfriday' | 'bugs' | 'sidesleeper' | 'blanket'

export const AUGMENT_IDS: readonly AugmentId[] = [
  'fresh', 'favorite', 'lastsheet', 'xray', 'lightweight', 'junkplus', 'memory', 'blackfriday', 'bugs', 'sidesleeper', 'blanket',
]

/** A picked augment. The same one can be picked again: every effect adds up. */
export interface PickedAugment {
  id: AugmentId
  /** Stammplatz only. */
  stat?: StatKey
}

/** Augments to choose from after every game. */
export const AUGMENT_CHOICES = 3
/** Time to choose before one is picked automatically. */
export const AUGMENT_MS = 45_000

/** What one of each does. */
export const FRESH_POINTS = 10
export const FAVORITE_BONUS = 5
export const LAST_SHEET_CARDS = 3
export const LAST_SHEET_BONUS = 15
/** Röntgenblick and Seitenschläfer. */
export const LUCK_CHANCE = 0.1
export const GAP_STEP = 5
export const MIN_WIDE_GAP = 5
export const MEMORY_BONUS = 10
export const MIN_SHOT_GOAL = 2
export const BUGS_POINTS = 10
export const BLANKET_REACH = 3
/** Every further Decke klauen; three points are strong already. */
export const BLANKET_STEP = 1

export function stacksOf(augments: readonly PickedAugment[] | undefined, id: AugmentId): number {
  return (augments ?? []).filter((augment) => augment.id === id).length
}

/** Picking it once more would change nothing. */
function isMaxed(augments: readonly PickedAugment[], id: AugmentId): boolean {
  const stacks = stacksOf(augments, id)
  if (id === 'lightweight') return WIDE_GAP - stacks * GAP_STEP <= MIN_WIDE_GAP
  if (id === 'blackfriday') return SPECIAL_GOALS.shot - stacks <= MIN_SHOT_GOAL
  if (id === 'xray' || id === 'sidesleeper') return stacks * LUCK_CHANCE >= 1
  return false
}

/** Rules of the Special Actions as they apply to one player. */
export interface PlayerRules {
  /** Bonus of the first, second, … Sperrmüll of a game. */
  junk: readonly number[]
  shotGoal: number
  wideGap: number
}

export function rulesFor(augments?: readonly PickedAugment[]): PlayerRules {
  return {
    // The extra ones come first, at full value.
    junk: [...Array.from({ length: stacksOf(augments, 'junkplus') }, () => JUNK_BONUS[0]), ...JUNK_BONUS],
    shotGoal: Math.max(MIN_SHOT_GOAL, SPECIAL_GOALS.shot - stacksOf(augments, 'blackfriday')),
    wideGap: Math.max(MIN_WIDE_GAP, WIDE_GAP - stacksOf(augments, 'lightweight') * GAP_STEP),
  }
}

/** What a player's augments add to a value of their card. `cards` counts the pile including the played card. */
export function valueBonus(augments: readonly PickedAugment[] | undefined, stat: StatKey, cards: number): number {
  if (!augments) return 0
  const favorite = augments.filter((augment) => augment.id === 'favorite' && augment.stat === stat).length * FAVORITE_BONUS
  return favorite + (cards <= LAST_SHEET_CARDS ? stacksOf(augments, 'lastsheet') * LAST_SHEET_BONUS : 0)
}

/** Chance per turn of Röntgenblick and Seitenschläfer. */
export function luckChance(augments: readonly PickedAugment[] | undefined, id: 'xray' | 'sidesleeper'): number {
  return Math.min(1, stacksOf(augments, id) * LUCK_CHANCE)
}

/** How far behind the best value Decke klauen still wins. */
export function blanketReach(augments?: readonly PickedAugment[]): number {
  const stacks = stacksOf(augments, 'blanket')
  return stacks > 0 ? BLANKET_REACH + (stacks - 1) * BLANKET_STEP : 0
}

/** Repeatable randomness: the same seed always gives the same numbers, so late requests replay a match exactly. */
export function seededRandom(seed: string): () => number {
  let state = 2166136261
  for (let index = 0; index < seed.length; index += 1) state = Math.imul(state ^ seed.charCodeAt(index), 16777619)
  return () => {
    state = (state + 0x6D2B79F5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** Different augments to choose from, without those that would do nothing any more. */
export function offerAugments(augments: readonly PickedAugment[], random: () => number): AugmentId[] {
  const pool = AUGMENT_IDS.filter((id) => !isMaxed(augments, id))
  return Array.from({ length: AUGMENT_CHOICES }, () => pool.splice(Math.floor(random() * pool.length), 1)[0])
}

const STATS: readonly StatKey[] = ['witterung', 'flecken', 'ambiente', 'komfort', 'charakter']

/** Spreads points over the values at random. Points are only taken where something is left to take. */
export function spreadPoints(values: CardStats, points: number, random: () => number): CardStats {
  const next = { ...values }
  for (let left = Math.abs(points); left > 0; left -= 1) {
    const open = points > 0 ? STATS : STATS.filter((stat) => next[stat] > 0)
    if (open.length === 0) break
    next[open[Math.floor(random() * open.length)]] += Math.sign(points)
  }
  return next
}
