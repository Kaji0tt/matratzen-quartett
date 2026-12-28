import { MATCH_WINS } from '@/lib/game-config'

/** Games won on the way to the match. */
export function MatchScore({ wins, compact = false }: { wins: number; compact?: boolean }) {
  if (compact) return <span className="match-score" role="img" aria-label={`${wins} von ${MATCH_WINS} Siegen`}><i className="is-won" /><b>{wins}</b></span>
  return (
    <span className="match-score" role="img" aria-label={`${wins} von ${MATCH_WINS} Siegen`}>
      {Array.from({ length: MATCH_WINS }, (_, index) => <i key={index} className={index < wins ? 'is-won' : undefined} />)}
    </span>
  )
}
