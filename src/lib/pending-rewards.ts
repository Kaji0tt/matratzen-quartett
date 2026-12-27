/**
 * Coins a guest earned but cannot keep yet: they are credited once this browser signs in.
 * Only a list of finished games; the amount that counts is the one the server recorded.
 */
export interface PendingReward {
  code: string
  gameId: string
  amount: number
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
      typeof entry?.gameId === 'string' && typeof entry.code === 'string' && typeof entry.amount === 'number'
      && Date.now() - entry.at < MAX_AGE_MS)
  } catch {
    return []
  }
}

function write(entries: PendingReward[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(entries.slice(-100)))
  } catch {
    // Storage blocked: the hint still shows, only the later credit is not possible.
  }
}

/** Remembers a game once and returns everything that is waiting. */
export function addPendingReward(entry: Omit<PendingReward, 'at'>): PendingReward[] {
  const current = readPendingRewards()
  const next = current.some(({ gameId }) => gameId === entry.gameId) ? current : [...current, { ...entry, at: Date.now() }]
  write(next)
  return next
}

export function removePendingReward(gameId: string): void {
  write(readPendingRewards().filter((entry) => entry.gameId !== gameId))
}
