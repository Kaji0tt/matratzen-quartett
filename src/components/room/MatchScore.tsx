import { winsNeeded } from '@/lib/game-config'

/** Games won on the way to the match. Matches started before the length could be set are a best of seven. */
export function MatchScore({ wins, bestOf = 7, compact = false }: { wins: number; bestOf?: number; compact?: boolean }) {
  const needed = winsNeeded(bestOf)
  const label = `${wins} von ${needed} Siegen`
  if (compact) return <span className="match-score" role="img" aria-label={label}><i className="is-won" /><b>{wins}</b></span>
  return (
    <span className="match-score" role="img" aria-label={label}>
      {Array.from({ length: needed }, (_, index) => <i key={index} className={index < wins ? 'is-won' : undefined} />)}
    </span>
  )
}
