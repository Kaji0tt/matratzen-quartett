import { useEffect, useState, type CSSProperties } from 'react'
import { LogOut, Trophy, WifiOff } from 'lucide-react'
import { DuelCard, type DuelOutcome } from '@/components/room/DuelCard'
import { PlayerAvatar } from '@/components/room/play-art'
import { useRevealStage } from '@/hooks/use-reveal-stage'
import type { Room } from '@/hooks/use-room'
import type { PublicGame } from '@/lib/game-protocol'
import { bestStat, statValue, STAT_KEYS, TURN_MS } from '@/lib/quartett-engine'
import type { Card } from '@/types'
import { STAT_LABELS } from '@/types/card-stats'

/** Highest possible value: base 100 plus the best modifier. */
const MAX_VALUE = 105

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

function cardCount(count: number): string {
  return `${count} ${count === 1 ? 'Karte' : 'Karten'}`
}

function meter(value: number | null): string {
  return `${Math.min(Math.max(value ?? 0, 0), MAX_VALUE) / MAX_VALUE * 100}%`
}

function TrickPips({ won, target }: { won: number; target: number }) {
  return (
    <span className="duel-pips" role="img" aria-label={`${won} von ${target} Stichen`}>
      {Array.from({ length: target }, (_, index) => <i key={index} className={index < won ? 'is-won' : undefined} />)}
    </span>
  )
}

export function GameScreen({ room, onLeave }: { room: Room; onLeave: () => void }) {
  const game = room.game!
  const me = room.me
  const seated = game.seats.includes(me)
  const players = new Map((room.room?.players ?? []).map((player) => [player.id, player]))
  const online = new Set(room.members.filter((member) => member.online).map((member) => member.id))
  const playing = game.phase === 'playing'
  const now = useNow(playing)
  const stage = useRevealStage(game.phase === 'reveal' ? game.revealEndsAt : null, room.clockOffset)

  const trick = game.phase === 'reveal' ? game.lastTrick : null
  const clash = !!trick && stage === 'clash'
  const decided = !!trick && stage === 'result'
  const compared = clash || decided
  const duel = game.seats.length === 2
  const myCount = game.counts[me] ?? 0
  const myTurn = playing && game.activeId === me
  // While a trick is on the table, whoever chose the value stays highlighted.
  const highlightId = trick ? trick.chooserId : game.activeId
  // clockOffset = server clock − local clock.
  const msLeft = game.turnEndsAt ? Math.max(0, game.turnEndsAt - (now + room.clockOffset)) : 0
  const secondsLeft = Math.ceil(msLeft / 1000)
  const target = game.targetTricks ?? 0
  const sprint = target > 0

  const playOf = (id: string) => trick?.plays.find((play) => play.playerId === id) ?? null
  const cardOf = (id: string): Card | null => trick ? playOf(id)?.card ?? null : id === me ? room.hand : null
  const myCard = seated ? cardOf(me) : null
  const best = myCard && myTurn ? bestStat(myCard) : null
  const opponents = game.seats.filter((id) => id !== me)
  const rival = duel ? opponents[0] : null
  const inTrick = (id: string) => trick ? playOf(id) !== null : (game.counts[id] ?? 0) > 0

  // The server already counts the running trick. Hold its numbers back until the cards have decided it.
  const pending = trick && !decided ? trick : null
  const cardsOf = (id: string) => {
    const played = pending?.plays.some((play) => play.playerId === id) ? 1 : 0
    return (game.counts[id] ?? 0) + played - (pending?.winnerId === id ? pending.wonCards : 0)
  }
  const tricksOf = (id: string) => (game.tricks[id] ?? 0) - (pending?.winnerId === id ? 1 : 0)
  const pot = pending ? (pending.winnerId ? pending.wonCards : game.pot) - pending.plays.length : game.pot

  const outcomeOf = (id: string): DuelOutcome =>
    !decided || !trick ? null : trick.winnerId === null ? 'tie' : trick.winnerId === id ? 'win' : 'lose'

  const renderCard = (id: string, side: 'left' | 'right' | 'center') => inTrick(id) ? (
    <DuelCard
      // A new round deals new cards instead of turning the old ones back.
      key={`${game.round}-${id}`}
      card={cardOf(id)}
      side={side}
      value={compared ? playOf(id)?.value ?? null : null}
      outcome={outcomeOf(id)}
      clash={clash}
      mood={!playing || game.activeId !== id ? null : id === me ? 'ready' : 'thinking'}
    />
  ) : <div key={id} className="duel-card duel-card--out"><span>Raus</span></div>

  const renderPlate = (id: string, className = '') => {
    const player = players.get(id)
    const cards = cardsOf(id)
    const gone = player?.left ?? false
    const offline = id !== me && (gone || player?.away || !online.has(id))
    return (
      <div key={id} className={`duel-plate${className}${highlightId === id ? ' duel-plate--active' : ''}${!inTrick(id) || gone ? ' duel-plate--out' : ''}`}>
        <PlayerAvatar id={id} name={name(game, id)} small />
        <span className="duel-plate__text">
          <span className="duel-plate__name">
            {offline && <WifiOff role="img" aria-label={gone ? 'hat das Spiel verlassen' : 'offline'} />}
            <strong>{id === me ? 'Du' : name(game, id)}</strong>
            <span>· {cards}<span className={duel ? undefined : 'sr-only'}> {cards === 1 ? 'Karte' : 'Karten'}</span></span>
          </span>
          {sprint && <TrickPips won={tricksOf(id)} target={target} />}
        </span>
      </div>
    )
  }

  const chooserAway = players.get(game.activeId)?.away || players.get(game.activeId)?.left
  const lastTrick = (sprint && Object.values(game.tricks).some((won) => won >= target))
    || game.round >= game.maxRounds
    || game.seats.filter((id) => (game.counts[id] ?? 0) > 0).length <= 1

  const status = () => {
    if (trick && !decided) {
      const chooser = trick.chooserId === me ? 'Du greifst' : `${name(game, trick.chooserId)} greift`
      return `${chooser} mit ${STAT_LABELS[trick.stat]} an${trick.autoPicked ? ' (automatisch)' : ''}`
    }
    if (trick) {
      const gained = cardCount(trick.wonCards - 1)
      if (trick.winnerId && trick.winnerId !== me && trick.winnerId === game.activeId && !lastTrick) {
        return `${name(game, trick.winnerId)} bekommt ${gained} und wählt als Nächstes.`
      }
      const result = trick.winnerId === null ? 'Alle gespielten Karten wandern in den Topf.'
        : trick.winnerId === me ? `+${gained} für dich.` : `${name(game, trick.winnerId)} bekommt ${gained}.`
      const next = lastTrick ? 'Das war der letzte Stich!'
        : game.activeId === me ? 'Du wählst als Nächstes.' : `${name(game, game.activeId)} wählt als Nächstes.`
      return `${result} ${next}`
    }
    if (myTurn) return room.picking ? 'Wert gewählt …' : 'Du bist dran! Mit welchem Wert greifst du an?'
    if (chooserAway) return `${name(game, game.activeId)} ist nicht da – wird gleich automatisch gespielt …`
    return `${name(game, game.activeId)} wählt einen Wert …`
  }

  const timer = playing && (
    <div
      className={`duel-timer${secondsLeft <= 5 ? ' duel-timer--low' : ''}`}
      style={{ '--progress': `${Math.min(100, (msLeft / TURN_MS) * 100)}%` } as CSSProperties}
      role="timer"
      aria-label={`Noch ${secondsLeft} Sekunden`}
    >
      <span><b aria-hidden="true">VS</b>{secondsLeft} s</span>
    </div>
  )

  const verdict = !trick ? '' : trick.winnerId === null ? 'Gleichstand!' : trick.winnerId === me ? 'Dein Stich!' : `${name(game, trick.winnerId)} sticht!`
  const banner = trick && (decided
    ? (
      <h2
        className={`duel-banner duel-banner--${trick.winnerId === null ? 'tie' : trick.winnerId === me ? 'win' : 'lose'}`}
        style={{ '--length': verdict.length } as CSSProperties}
      >
        {verdict}
      </h2>
    )
    : <span className="play-brush duel-stat-brush">{STAT_LABELS[trick.stat]}</span>)

  const winnerSide = decided && trick?.winnerId && duel
    ? trick.winnerId === (seated ? me : game.seats[0]) ? ' duel-arena--left' : ' duel-arena--right' : ''

  return (
    <div className="play-screen">
      <div className="play-shell duel-shell">
        <header className="play-topbar">
          <button type="button" className="play-icon-button" aria-label="Spiel verlassen" onClick={onLeave}><LogOut aria-hidden="true" /></button>
          <span className="duel-mode">{sprint ? <><Trophy aria-hidden="true" />Sprint bis {target} Stiche</> : <>Runde {game.round} / {game.maxRounds}</>}</span>
          <span className={`duel-pot${pot > 0 ? ' duel-pot--filled' : ''}`}>Topf {pot}</span>
        </header>

        {duel && (
          <div className="duel-plates">
            {(seated ? [me, rival!] : game.seats).map((id, index) => renderPlate(id, index === 1 ? ' duel-plate--right' : ''))}
          </div>
        )}

        <section className={`duel-arena${duel ? '' : ' duel-arena--table'}${clash ? ' duel-arena--clash' : ''}${winnerSide}`} aria-label="Spielfeld">
          <div className="duel-stage" aria-hidden="true">
            <span className="duel-stage__sun" />
            <span className="duel-stage__floor" />
            <span className="duel-stage__glow" />
          </div>
          <div className="duel-arena__banner">{banner}</div>
          {duel ? (
            <div className="duel-row">
              {(seated ? [me, rival!] : game.seats).map((id, index) => renderCard(id, index === 0 ? 'left' : 'right'))}
              {clash && <span className="duel-burst" aria-hidden="true" />}
              {timer}
            </div>
          ) : (
            <>
              <div className="duel-row">
                {(seated ? opponents : game.seats).map((id) => (
                  <div key={id} className="duel-seat">{renderCard(id, 'center')}{renderPlate(id)}</div>
                ))}
              </div>
              <div className="duel-row duel-row--mine">
                {seated && <><span /><div className="duel-seat">{renderCard(me, 'center')}{renderPlate(me)}</div></>}
                {timer}
              </div>
            </>
          )}
        </section>

        <p className={`duel-status${myTurn ? ' duel-status--mine' : ''}`} role="status" aria-live="polite">{status()}</p>

        {seated && (myCard || myCount > 0) && (
          <div className={duel ? 'duel-values' : 'play-stats duel-values--table'} role="group" aria-label="Wert wählen">
            {STAT_KEYS.map((stat) => {
              const chosen = trick?.stat === stat
              const mine = myCard ? statValue(myCard, stat) : null
              const rivalPlay = rival && chosen && compared ? playOf(rival) : null
              const state = `${chosen ? ' is-chosen' : trick ? ' is-dimmed' : ''}${stat === best ? ' is-best' : ''}`
              const shared = { type: 'button' as const, disabled: !myTurn || room.picking || !myCard, onClick: () => room.pick(stat) }
              if (!duel) {
                return <button key={stat} {...shared} className={`play-stat${state}`}>{STAT_LABELS[stat]}<b>{mine ?? '–'}</b></button>
              }
              return (
                <button
                  key={stat}
                  {...shared}
                  className={`duel-value${state}`}
                  aria-label={`${STAT_LABELS[stat]}: dein Wert ${mine ?? 'wird geladen'}${rivalPlay ? `, ${name(game, rival!)} hat ${rivalPlay.value}` : ''}`}
                >
                  <b>{mine ?? '–'}</b>
                  <span className="duel-value__bar duel-value__bar--mine"><i style={{ width: meter(mine) }} /></span>
                  <span>{STAT_LABELS[stat]}</span>
                  <span className="duel-value__bar"><i style={{ width: meter(rivalPlay?.value ?? null) }} /></span>
                  <b className={rivalPlay ? undefined : 'duel-value__unknown'}>{rivalPlay ? rivalPlay.value : '?'}</b>
                </button>
              )
            })}
          </div>
        )}

        {seated && !myCard && myCount === 0 && (
          <p className="play-spectate">Du hast keine Karten mehr. Schau zu, wer gewinnt – die Revanche wartet.</p>
        )}
        {!seated && (
          <p className="play-spectate">Hier läuft gerade eine Runde. Du schaust zu und bist bei der Revanche dabei.</p>
        )}
      </div>
    </div>
  )
}
