import type { Card } from '../types/index.ts'

/**
 * Finished games of a guest, with the cards opened from them. They live in this browser only and move
 * to an account once somebody signs in here.
 */
export interface PendingReward {
  code: string
  gameId: string
  at: number
  /** The guest's copies. Missing until the server has handed them out. */
  cards?: Card[]
}

const KEY = 'matratzen-quartett-pending-rewards'
/** The server keeps unopened rewards this long, see REWARD_TTL_HOURS in the game function. Opened cards do not expire. */
const MAX_AGE_MS = 7 * 24 * 3_600_000
/** Far below the browser's storage limit of about 5 MB. */
const MAX_ENTRIES = 1_000

export function readPendingRewards(): PendingReward[] {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '[]')
    if (!Array.isArray(stored)) return []
    return (stored as PendingReward[]).filter((entry) =>
      typeof entry?.gameId === 'string' && typeof entry.code === 'string'
      && (Array.isArray(entry.cards) || Date.now() - entry.at < MAX_AGE_MS))
  } catch {
    return []
  }
}

function write(entries: PendingReward[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(entries.slice(-MAX_ENTRIES)))
  } catch {
    // Storage blocked: the cards can still be opened, only keeping them is not possible.
  }
}

/** Remembers a game once. */
export function addPendingReward(entry: Pick<PendingReward, 'code' | 'gameId'>): void {
  const current = readPendingRewards()
  if (!current.some(({ gameId }) => gameId === entry.gameId)) write([...current, { ...entry, at: Date.now() }])
}

/** Keeps the cards the server handed out for a remembered game. */
export function storeGuestCards(gameId: string, cards: Card[]): void {
  write(readPendingRewards().map((entry) => entry.gameId === gameId ? { ...entry, cards } : entry))
}

export function removePendingReward(gameId: string): void {
  write(readPendingRewards().filter((entry) => entry.gameId !== gameId))
}

/** Every copy this guest has, newest first. */
export function readGuestCards(): (Card & { copyId: string })[] {
  return readPendingRewards().reverse().flatMap(({ gameId, cards = [] }) => cards.map((card, index) => ({ ...card, copyId: `${gameId}:${index}` })))
}
