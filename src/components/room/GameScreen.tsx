import { useEffect, useState, type CSSProperties } from 'react'
import { Layers, LogOut, Trophy, WifiOff } from 'lucide-react'
import { StreetCard } from '@/components/cards/StreetCard'
import { PlayerAvatar } from '@/components/room/play-art'
import type { Room } from '@/hooks/use-room'
import type { PublicGame } from '@/lib/game-protocol'
import { bestStat, statValue, STAT_KEYS, TURN_MS } from '@/lib/quartett-engine'
import { STAT_LABELS } from '@/types/card-stats'

function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [active])
  return now
}

function name(game: PublicGame, id: string): string {
  return game.names[id] ?? 'Jemand'
}

export function GameScreen({ room, onLeave }: { room: Room; onLeave: () => void }) {
  const game = room.game!
  const me = room.me
  const seated = game.seats.includes(me)
  const players = new Map((room.room?.players ?? []).map((player) => [player.id, player]))
  const online = new Set(room.members.filter((member) => member.online).map((member) => member.id))
  const now = useNow(game.phase === 'playing')
  const myCard = seated ? room.hand : null
  const myCount = game.counts[me] ?? 0
  const myTurn = game.phase === 'playing' && game.activeId === me
  // clockOffset = server clock − local clock.
  const msLeft = game.turnEndsAt ? Math.max(0, game.turnEndsAt - (now + room.clockOffset)) : 0
  const secondsLeft = Math.ceil(msLeft / 1000)
  const opponents = game.seats.filter((id) => id !== me)
  const trick = game.lastTrick
  const best = myCard ? bestStat(myCard) : null
  const target = game.targetTricks ?? 0
  const sprint = target > 0

  return (
    <div className="play-screen">
      <div className="play-shell">
        <header className="play-topbar">
          <button type="button" className="play-icon-button" aria-label="Spiel verlassen" onClick={onLeave}><LogOut aria-hidden="true" /></button>
          <span className="play-round">{sprint ? <><Trophy aria-hidden="true" style={{ width: 14, height: 14 }} />Sprint · {target} Stiche gewinnen</> : <>Runde {game.round} / {game.maxRounds}</>}</span>
          <span className="play-topbar__spacer" />
        </header>

        <ul className="play-opponents" aria-label="Mitspieler:innen">
          {opponents.map((id) => {
            const cards = game.counts[id] ?? 0
            const player = players.get(id)
            const gone = player?.left ?? false
            const offline = gone || player?.away || !online.has(id)
            return (
              <li key={id} className={`play-opponent${game.activeId === id && game.phase === 'playing' ? ' play-opponent--active' : ''}${cards === 0 || gone ? ' play-opponent--out' : ''}`}>
                <PlayerAvatar id={id} name={name(game, id)} small />
                <span className="play-opponent__text">
                  <strong>{name(game, id)}</strong>
                  <span>
                    {cards === 0 ? 'raus' : gone ? <><WifiOff aria-hidden="true" />weg</> : offline ? <><WifiOff aria-hidden="true" />offline</> : <><Layers aria-hidden="true" />{cards}</>}
                    {sprint && <><Trophy aria-hidden="true" />{game.tricks[id] ?? 0}/{target}</>}
                    <span className="sr-only">{cards} Karten{sprint ? `, ${game.tricks[id] ?? 0} von ${target} Stichen` : ''}</span>
                  </span>
                </span>
              </li>
            )
          })}
        </ul>

        {game.phase === 'playing' && (
          <div className={`play-status${myTurn ? ' play-status--mine' : ''}`} role="status" aria-live="polite">
            <span>
              {myTurn
                ? room.picking ? 'Wert gewählt …' : 'Du bist dran! Wähle deinen stärksten Wert.'
                : players.get(game.activeId)?.away || players.get(game.activeId)?.left
                  ? `${name(game, game.activeId)} ist nicht da – wird gleich automatisch gespielt …`
                  : `${name(game, game.activeId)} wählt einen Wert …`}
            </span>
            <span className="play-status__timer" style={{ '--progress': `${Math.min(100, (msLeft / TURN_MS) * 100)}%` } as CSSProperties} aria-label={`Noch ${secondsLeft} Sekunden`}>
              <span>{secondsLeft}</span>
            </span>
          </div>
        )}

        {game.phase === 'reveal' && trick && (
          <section className="play-reveal" aria-live="polite">
            <div className="play-reveal__head">
              <span className="play-brush">{STAT_LABELS[trick.stat].toUpperCase()}</span>
              <p className="play-note">
                {trick.chooserId === me ? 'Du hast' : `${name(game, trick.chooserId)} hat`} {STAT_LABELS[trick.stat]} gewählt
                {trick.autoPicked ? ' (automatisch)' : ''}
              </p>
            </div>
            <h2 className={`play-reveal__result${trick.winnerId ? ' play-reveal__result--win' : ''}`}>
              {trick.winnerId
                ? trick.winnerId === me ? `Dein Stich! +${trick.wonCards - 1} Karten` : `${name(game, trick.winnerId)} holt den Stich`
                : `Gleichstand! ${game.pot} Karten im Topf`}
            </h2>
            <div className="play-reveal__grid">
              {trick.plays.map((play) => (
                <div key={play.playerId} className={`play-reveal__play play-reveal__play--${play.card.rarity}${play.playerId === trick.winnerId ? ' play-reveal__play--winner' : ''}`}>
                  <span className="play-reveal__player"><PlayerAvatar id={play.playerId} name={name(game, play.playerId)} small />{play.playerId === me ? 'Du' : name(game, play.playerId)}</span>
                  <span className="play-reveal__card">{play.card.name}</span>
                  <span className="play-reveal__value">{play.value}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {game.phase === 'playing' && myCard && (
          <section className="play-hand" aria-label="Deine oberste Karte">
            <div className="play-hand__card"><StreetCard card={myCard} /></div>
            <div className="play-stats" role="group" aria-label="Wert wählen">
              {STAT_KEYS.map((stat) => (
                <button
                  key={stat}
                  type="button"
                  className={`play-stat${myTurn && stat === best ? ' play-stat--best' : ''}`}
                  disabled={!myTurn || room.picking}
                  onClick={() => room.pick(stat)}
                >
                  {STAT_LABELS[stat]}<b>{statValue(myCard, stat)}</b>
                </button>
              ))}
            </div>
          </section>
        )}

        {game.phase === 'playing' && seated && !myCard && myCount > 0 && (
          <p className="play-spectate">Deine Karte wird geladen …</p>
        )}
        {seated && myCount === 0 && game.phase !== 'finished' && (
          <p className="play-spectate">Du hast keine Karten mehr. Schau zu, wer gewinnt – die Revanche wartet.</p>
        )}
        {!seated && (
          <p className="play-spectate">Hier läuft gerade eine Runde. Du schaust zu und bist bei der Revanche dabei.</p>
        )}

        {seated && (
          <div className="play-pile">
            <span><Layers aria-hidden="true" />Dein Stapel: {myCount}</span>
            {sprint && <span><Trophy aria-hidden="true" />Deine Stiche: {game.tricks[me] ?? 0} / {target}</span>}
            {game.pot > 0 && <span>Topf: {game.pot}</span>}
          </div>
        )}
      </div>
    </div>
  )
}
