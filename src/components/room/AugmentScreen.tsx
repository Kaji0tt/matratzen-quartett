import { useEffect, useState } from 'react'
import { Check, Loader2, LogOut } from 'lucide-react'
import { AugmentEmblem } from '@/components/room/AugmentEmblem'
import { AugmentIcons } from '@/components/room/AugmentList'
import { MatchScore } from '@/components/room/MatchScore'
import { PlayerAvatar } from '@/components/room/play-art'
import { PlayScreen } from '@/components/room/PlayScreen'
import type { Room } from '@/hooks/use-room'
import { AUGMENT_NAMES, augmentEffect } from '@/lib/augment-texts'
import { stacksOf, type AugmentId } from '@/lib/augments'
import type { PublicMatch } from '@/lib/game-protocol'
import { STAT_KEYS, targetReached, type StatKey } from '@/lib/quartett-engine'
import { STAT_LABELS } from '@/types/card-stats'

/** Between two games of a match: the score, and one of three augments to pick. */
export function AugmentScreen({ room, match, onLeave }: { room: Room; match: PublicMatch; onLeave: () => void }) {
  const game = room.game!
  const me = room.me
  const [picked, setPicked] = useState<AugmentId | null>(null)
  const [stat, setStat] = useState<StatKey | null>(null)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [])

  const name = (id: string) => id === me ? 'Du' : game.names[id] ?? 'Jemand'
  const offer = match.offers[me]
  /** How many the player would have after picking this one. */
  const stacksWith = (id: AugmentId) => stacksOf(match.augments[me], id) + 1
  const secondsLeft = Math.ceil(Math.max(0, (game.turnEndsAt ?? 0) - (now + room.clockOffset)) / 1000)
  const waitingFor = Object.keys(match.offers).filter((id) => id !== me).map(name)
  const needsStat = picked === 'favorite' && !stat
  /** Nobody got all tricks, and more than one player still had cards. */
  const limitReached = !!game.roundLimit && !targetReached(game) && game.seats.filter((id) => game.counts[id] > 0).length > 1
  const title = match.lastWinner === null ? 'Unentschieden!' : match.lastWinner === me ? 'Dein Spiel!' : `${name(match.lastWinner)} holt Spiel ${match.number}`

  return (
    <PlayScreen className="augment-screen">
      <header className="play-topbar">
        <button type="button" className="play-icon-button" aria-label="Match verlassen" onClick={onLeave}><LogOut aria-hidden="true" /></button>
        <span className="duel-mode">Spiel {match.number} von {match.bestOf ?? 7} vorbei</span>
        <span className={`augment-timer${secondsLeft <= 10 ? ' augment-timer--low' : ''}`} role="timer" aria-label={`Noch ${secondsLeft} Sekunden`}>{secondsLeft} s</span>
      </header>

      <h1 className="augment-title">{title}</h1>
      {limitReached && <p className="augment-reason">Nach {game.roundLimit} Runden zählen die meisten Stiche.</p>}
      <ul className="augment-standings" aria-label="Spielstand">
        {game.seats.map((id) => (
          <li key={id} className={id === match.lastWinner ? 'is-winner' : undefined}>
            <PlayerAvatar id={id} name={game.names[id] ?? '?'} small />
            <strong>{name(id)}<small>{game.tricks[id]} Stiche</small></strong>
            <AugmentIcons augments={match.augments[id]} />
            <MatchScore wins={match.wins[id]} bestOf={match.bestOf} />
            {match.offers[id] ? <Loader2 className="augment-standings__wait" role="img" aria-label="wählt noch" /> : <Check role="img" aria-label="hat gewählt" />}
          </li>
        ))}
      </ul>

      {offer ? (
        <>
          <h2 className="augment-heading">Wähle dein Augment</h2>
          <div className="augment-offers" role="group" aria-label="Augments zur Auswahl">
            {offer.map((id) => (
              <button key={id} type="button" className={`augment-offer augment--${id}`} aria-pressed={picked === id} disabled={room.choosing} onClick={() => setPicked(id)}>
                <AugmentEmblem augment={id} />
                <span>
                  <strong>{AUGMENT_NAMES[id]}{stacksWith(id) > 1 && <small>Stufe {stacksWith(id)}</small>}</strong>
                  {augmentEffect(id, id === 'favorite' ? 1 : stacksWith(id))}
                </span>
              </button>
            ))}
          </div>
          {picked === 'favorite' && (
            <div className="augment-stats" role="group" aria-label="Wert für deinen Stammplatz">
              {STAT_KEYS.map((key) => (
                <button key={key} type="button" aria-pressed={stat === key} disabled={room.choosing} onClick={() => setStat(key)}>{STAT_LABELS[key]}</button>
              ))}
            </div>
          )}
          <div className="play-dock">
            <button
              type="button" className="play-cta" disabled={!picked || needsStat || room.choosing}
              onClick={() => { if (picked) room.chooseAugment(picked, picked === 'favorite' ? stat ?? undefined : undefined) }}
            >
              {room.choosing && <Loader2 className="play-spinner" aria-hidden="true" />}
              {needsStat ? 'Wert wählen' : 'Nehmen'}
            </button>
          </div>
        </>
      ) : (
        <div className="play-center" role="status">
          <Loader2 className="play-spinner" aria-hidden="true" />
          <p>{waitingFor.length > 0 ? `${waitingFor.join(' und ')} ${waitingFor.length > 1 ? 'wählen' : 'wählt'} noch …` : 'Gleich geht es weiter …'}</p>
        </div>
      )}
    </PlayScreen>
  )
}
