/**
 * Value ranges per rarity, shared by the editor, moderation and demo cards. Relative imports only, so tests can load it.
 * `private.check_card_balance` in the database enforces the same ranges for peak and total.
 */
import type { CardStats, Rarity } from '../types/index.ts'

interface StatBand {
  /** Range of the highest printed value. A copy's condition adds up to 5, so common stays at 75 and epic below 100. */
  peak: readonly [number, number]
  /** Range of all five values together. It grows slower than the peak, so strong cards keep real weaknesses. */
  total: readonly [number, number]
  /** `fitStats` keeps the other values at or below this. */
  second: number
}

export const STAT_BANDS: Record<Rarity, StatBand> = {
  common: { peak: [55, 70], total: [210, 235], second: 65 },
  rare: { peak: [75, 84], total: [230, 250], second: 74 },
  epic: { peak: [88, 94], total: [245, 265], second: 80 },
  legendary: { peak: [100, 100], total: [260, 280], second: 80 },
}

const within = (value: number, [min, max]: readonly [number, number]) => value >= min && value <= max
const clamp = (value: number, [min, max]: readonly [number, number]) => Math.min(max, Math.max(min, value))
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

export function statsFit(stats: CardStats, rarity: Rarity): boolean {
  const values = Object.values(stats)
  return within(Math.max(...values), STAT_BANDS[rarity].peak) && within(sum(values), STAT_BANDS[rarity].total)
}

/** Moves the values into the range of a rarity and changes as little as possible. The order of the values stays the same. */
export function fitStats(stats: CardStats, rarity: Rarity): CardStats {
  if (statsFit(stats, rarity)) return { ...stats }
  const band = STAT_BANDS[rarity]
  const keys = Object.keys(stats) as (keyof CardStats)[]
  const top = keys.reduce((best, key) => stats[key] > stats[best] ? key : best)
  const peak = clamp(stats[top], band.peak)
  const others = keys.filter((key) => key !== top)
  const limit = Math.min(band.second, peak - 1)
  const rest = clamp(peak + sum(others.map((key) => stats[key])), band.total) - peak

  // Scale the others by one common factor; values that reach the limit stay there.
  const scaled = (factor: number) => others.map((key) => Math.min(limit, Math.max(stats[key], 1) * factor))
  let low = 0
  let high = 100
  for (let step = 0; step < 60; step += 1) {
    const middle = (low + high) / 2
    if (sum(scaled(middle)) > rest) high = middle
    else low = middle
  }
  const exact = scaled(low)
  const result = exact.map(Math.floor)
  // Hand out what rounding down took away, largest remainder first.
  const order = exact.map((_, index) => index)
    .sort((a, b) => (exact[b] - result[b]) - (exact[a] - result[a]) || exact[b] - exact[a])
  for (let missing = rest - sum(result), next = 0; missing > 0; next = (next + 1) % order.length) {
    if (result[order[next]] >= limit) continue
    result[order[next]] += 1
    missing -= 1
  }
  return { ...stats, [top]: peak, ...Object.fromEntries(others.map((key, index) => [key, result[index]])) }
}

/** What a rarity allows, for the moderation screens. */
export function describeBand(rarity: Rarity): string {
  const { peak, total } = STAT_BANDS[rarity]
  return `Höchster Wert ${peak[0] === peak[1] ? `genau ${peak[0]}` : `${peak[0]} bis ${peak[1]}`}, Summe ${total[0]} bis ${total[1]}`
}
