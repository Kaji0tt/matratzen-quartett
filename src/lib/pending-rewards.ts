/**
 * Finished games whose cards a guest cannot keep yet: they are handed out once this browser signs in.
 */
export interface PendingReward {
  code: string
  gameId: string
  /** Cards shown to the guest; what counts is the number the server recorded. Missing in older entries. */
  count?: number
  at: number
}

const KEY = 'matratzen-quartett-pending-rewards'
/** The server keeps unclaimed rewards this long, see REWARD_TTL_HOURS in the game function. */
const MAX_AGE_MS = 7 * 24 * 3_600_000

export function readPendingRewards(): PendingReward[] {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '[]')
    if (!Array.isArray(stored)) return []
    return (stored as PendingReward[]).filter((entry) =>
      typeof entry?.gameId === 'string' && typeof entry.code === 'string'
      && Date.now() - entry.at < MAX_AGE_MS)
  } catch {
    return []
  }
}

function write(entries: PendingReward[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(entries.slice(-100)))
  } catch {
    // Storage blocked: the hint still shows, only the later claim is not possible.
  }
}

/** Remembers a game once and returns how many cards are waiting. */
export function addPendingReward(entry: Omit<PendingReward, 'at'>): number {
  const current = readPendingRewards()
  const next = current.some(({ gameId }) => gameId === entry.gameId) ? current : [...current, { ...entry, at: Date.now() }]
  write(next)
  return next.reduce((sum, { count }) => sum + (count ?? 1), 0)
}

export function removePendingReward(gameId: string): void {
  write(readPendingRewards().filter((entry) => entry.gameId !== gameId))
}
