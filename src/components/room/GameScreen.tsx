import { useEffect, useState, type CSSProperties } from 'react'
import { Heart, Lock, LogOut, Skull, Trophy, WifiOff } from 'lucide-react'
import { CardDetailModal, type CollectionCarouselSlide } from '@/components/cards/CardDetailModal'
import { DuelCard, type DuelOutcome } from '@/components/room/DuelCard'
import { HandTray } from '@/components/room/HandTray'
import { PlayerAvatar } from '@/components/room/play-art'
import { PlayScreen } from '@/components/room/PlayScreen'
import { SpecialBar } from '@/components/room/SpecialBar'
import { SpecialEmblem } from '@/components/room/SpecialEmblem'
import { PlayedShow, UnlockShow } from '@/components/room/SpecialShow'
import { StatModifier } from '@/components/room/StatModifier'
import { usePlayedSpecial } from '@/hooks/use-played-special'
import { useRevealStage } from '@/hooks/use-reveal-stage'
import type { Room } from '@/hooks/use-room'
import { describeCondition, signedModifier } from '@/lib/card-condition'
import type { PublicGame } from '@/lib/game-protocol'
import { bestStat, LAY_MS, statValue, STAT_KEYS, TURN_MS, type StatKey } from '@/lib/quartett-engine'
import { SPECIAL_NAMES, type SpecialRules } from '@/lib/special-texts'
import { boostedValue, isAllIn, isFlipped, REACT_MS } from '@/lib/specials'
import { startingCards, survivalOf, type Survival } from '@/lib/survival'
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

/** Everything about a card that its face does not spell out. */
function cardFacts(card: Card, holder: string | null) {
  const condition = describeCondition(card)
  const added = new Date(card.created_at)
  return [
    ...(holder ? [{ label: 'Gespielt von', value: holder }] : []),
    ...(condition ? [{ label: 'Zustand', value: `${condition.label} · ${condition.description} (${signedModifier(condition.total)} auf alle Werte verteilt)` }] : []),
    { label: 'Fundort', value: [card.location, card.city].filter(Boolean).join(', ') },
    ...(Number.isNaN(added.getTime()) ? [] : [{ label: 'Im Quartett', value: `seit ${added.toLocaleDateString('de-DE')}` }]),
  ]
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

/** One segment per card of the starting hand: an empty bar means knocked out. */
function LifeBar({ cards, start, survival }: { cards: number; start: number; survival: Survival }) {
  return (
    <span className="duel-life" aria-hidden="true">
      {survival === 'critical' || survival === 'out' ? <Skull /> : <Heart />}
      <span>{Array.from({ length: start }, (_, index) => <i key={index} className={index < cards ? 'is-left' : undefined} />)}</span>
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
  const laying = game.phase === 'laying'
  const reacting = game.phase === 'reacting'
  const waiting = playing || reacting || laying
  const now = useNow(waiting)
  const [detail, setDetail] = useState<{ slides: CollectionCarouselSlide[]; startId: string } | null>(null)
  // The finished trick. `trick` follows once the cards turn over, after played Special Actions were shown.
  const settled = game.phase === 'reveal' ? game.lastTrick : null
  const stage = useRevealStage(settled ? game.revealEndsAt : null, room.clockOffset, {
    introMs: settled?.introMs, revealMs: settled?.revealMs, unlocks: !!settled?.unlocked?.length,
  })
  const trick = stage === 'special' ? null : settled
  const clash = !!trick && stage === 'clash'
  const decided = !!trick && (stage === 'result' || stage === 'unlock')
  const compared = clash || decided
  const duel = game.seats.length === 2
  const myCount = game.counts[me] ?? 0
  const myTurn = playing && game.activeId === me
  // While a trick is on the table, whoever chose the value stays highlighted.
  const highlightId = settled ? settled.chooserId : game.activeId
  // Hand mode: a value is announced, then everyone lays one of three cards face down.
  const handMode = game.handMode ?? null
  const laid = handMode?.laid ?? []
  // Someone else chooses the value: the own values are greyed out until then.
  const locked = playing && seated && !myTurn && myCount > 0
  const mustLay = laying && seated && !laid.includes(me) && room.handReady
  // clockOffset = server clock − local clock.
  const msLeft = game.turnEndsAt ? Math.max(0, game.turnEndsAt - (now + room.clockOffset)) : 0
  const secondsLeft = Math.ceil(msLeft / 1000)
  const target = game.targetTricks ?? 0
  const sprint = target > 0

  // Special Actions
  // The server already knows what the trick unlocks. Nothing may give it away before the cards decide it.
  const secret = (settled && stage !== 'unlock' && settled.unlocked) || []
  const specials = game.specials ? {
    ...game.specials,
    ready: Object.fromEntries(game.seats.map((id) => [id, (game.specials!.ready[id] ?? [])
      .filter((special) => !secret.some((entry) => entry.playerId === id && entry.special === special))])),
    progress: (settled && (!decided || secret.length > 0) && settled.before?.progress) || game.specials.progress,
  } : null
  const played = settled?.specials ?? specials?.active ?? []
  const show = usePlayedSpecial(played, room.clockOffset)
  const playedBy = (id: string) => played.find((entry) => entry.playerId === id) ?? null
  const rules: SpecialRules = { sprint, handMode: !!handMode, junkUsed: specials?.junkPlayed?.[me] ?? 0 }
  const mustReact = reacting && !!specials?.reactors.includes(me)
  const mayPlaySpecial = !!specials && !playedBy(me) && (myTurn || mustReact || mustLay)
  const flipped = isFlipped(played)
  const allIn = isAllIn(played)

  const playOf = (id: string) => trick?.plays.find((play) => play.playerId === id) ?? null
  const cardOf = (id: string): Card | null => {
    if (trick) return playOf(id)?.card ?? null
    if (id !== me) return null
    if (!handMode) return room.hand
    return laid.includes(me) ? room.handCards.find((card) => card.id === room.laidCardId) ?? null : null
  }
  const myCard = seated ? cardOf(me) : null
  const myValue = (card: Card, stat: StatKey) => boostedValue(statValue(card, stat), stat, playedBy(me))
  const best = myCard && myTurn && !handMode
    ? played.length === 0 ? bestStat(myCard)
      : STAT_KEYS.reduce((top, stat) => (flipped ? -1 : 1) * (myValue(myCard, stat) - myValue(myCard, top)) > 0 ? stat : top)
    : null
  const opponents = game.seats.filter((id) => id !== me)
  const rival = duel ? opponents[0] : null
  const inTrick = (id: string) => settled ? settled.plays.some((play) => play.playerId === id) : (game.counts[id] ?? 0) > 0

  // The server already counts the running trick. Hold its numbers back until the cards have decided it.
  const pending = settled && !decided ? settled : null
  const cardsOf = (id: string) => {
    if (pending?.before) return (handMode ? pending.before.won?.[id] ?? 0 : (pending.before.counts[id] ?? 0) - (trick ? 1 : 0))
    if (handMode) return (handMode.won[id] ?? 0) - (pending?.winnerId === id ? pending.wonCards : 0)
    const played = pending?.plays.some((play) => play.playerId === id) ? 1 : 0
    return (game.counts[id] ?? 0) + played - (pending?.winnerId === id ? pending.wonCards : 0)
  }
  const tricksOf = (id: string) => pending?.before ? pending.before.tricks[id] ?? 0 : (game.tricks[id] ?? 0) - (pending?.winnerId === id ? 1 : 0)
  const startCards = startingCards(game.counts, game.pot, game.seats.length)
  const pot = pending?.before ? pending.before.pot : pending ? (pending.winnerId ? pending.wonCards : game.pot) - pending.plays.length : game.pot

  const outcomeOf = (id: string): DuelOutcome =>
    !decided || !trick ? null : trick.winnerId === null ? 'tie' : trick.winnerId === id ? 'win' : 'lose'

  const openCards = (cards: { card: Card; holder: string | null }[], startId: string) => setDetail({
    startId,
    slides: cards.map(({ card, holder }) => ({ id: card.id, card, owned: true, facts: cardFacts(card, holder) })),
  })
  const openTableCard = (opened: Card) => openCards(
    trick ? trick.plays.map((play) => ({ card: play.card, holder: play.playerId === me ? 'dir' : name(game, play.playerId) })) : [{ card: opened, holder: null }],
    opened.id,
  )

  const renderCard = (id: string, side: 'left' | 'right' | 'center') => inTrick(id) && handMode && !settled && !laid.includes(id) ? (
    <div key={`slot-${id}`} className={`duel-card duel-card--${side} duel-card--slot${laying ? ' duel-card--awaited' : ''}`}>
      <span>{!laying ? '' : id === me ? 'Leg eine Karte' : 'überlegt\u00a0…'}</span>
    </div>
  ) : inTrick(id) ? (
    <DuelCard
      // A new round deals new cards instead of turning the old ones back.
      key={`${game.round}-${id}`}
      card={cardOf(id)}
      side={side}
      value={compared ? playOf(id)?.value ?? null : null}
      special={show?.playerId === id ? null : playedBy(id)?.special ?? null}
      outcome={outcomeOf(id)}
      clash={clash}
      onOpen={openTableCard}
      mood={!playing || game.activeId !== id ? null : id === me ? 'ready' : 'thinking'}
    />
  ) : <div key={id} className="duel-card duel-card--out"><span>Raus</span></div>

  const renderPlate = (id: string, className = '') => {
    const player = players.get(id)
    const cards = cardsOf(id)
    const gone = player?.left ?? false
    const survival = handMode ? null : survivalOf(cards, startCards)
    const offline = id !== me && (gone || player?.away || !online.has(id))
    return (
      <div key={id} className={`duel-plate${className}${(laying ? !laid.includes(id) : highlightId === id) ? ' duel-plate--active' : ''}${!inTrick(id) || gone ? ' duel-plate--out' : ''}${survival ? ` duel-plate--${survival === 'out' ? 'dead' : survival}` : ''}`}>
        <PlayerAvatar id={id} name={name(game, id)} small />
        <span className="duel-plate__text">
          <span className="duel-plate__name">
            {offline && <WifiOff role="img" aria-label={gone ? 'hat das Spiel verlassen' : 'offline'} />}
            <strong>{id === me ? 'Du' : name(game, id)}</strong>
            <span>· {cards}<span className={duel ? undefined : 'sr-only'}> {cards === 1 ? 'Karte' : 'Karten'}</span></span>
          </span>
          {sprint && <TrickPips won={tricksOf(id)} target={target} />}
          {survival && <LifeBar cards={cards} start={startCards} survival={survival} />}
        </span>
        {id !== me && !!specials?.ready[id]?.length && (
          <span className="duel-plate__specials" role="img" aria-label={`Bereit: ${specials.ready[id].map((special) => SPECIAL_NAMES[special]).join(', ')}`}>
            {specials.ready[id].map((special) => <SpecialEmblem key={special} special={special} />)}
          </span>
        )}
        {survival === 'critical' && <span className="duel-plate__alarm">{cards === 1 ? 'Letzte Karte!' : `Nur noch ${cards}!`}</span>}
      </div>
    )
  }

  const announced = settled?.stat ?? handMode?.stat ?? specials?.announced ?? null
  const chooserAway = players.get(game.activeId)?.away || players.get(game.activeId)?.left
  const lastTrick = (sprint && Object.values(game.tricks).some((won) => won >= target))
    || game.round >= game.maxRounds
    || game.seats.filter((id) => (game.counts[id] ?? 0) > 0).length <= 1

  const status = () => {
    if (settled && !trick) return 'Gleich werden die Karten aufgedeckt …'
    if (reacting && announced) {
      const attack = `${game.activeId === me ? 'Du greifst' : `${name(game, game.activeId)} greift`} mit ${STAT_LABELS[announced]} an`
      if (mustReact) return `${attack}. Tippe eine Special Action an oder passe.`
      const others = (specials?.reactors ?? []).map((id) => name(game, id))
      return others.length > 0 ? `${attack}. ${others.length > 2 ? 'Die anderen können' : `${others.join(' und ')} ${others.length > 1 ? 'können' : 'kann'}`} noch reagieren …` : `${attack} …`
    }
    if (trick && !decided) {
      if (handMode) return `${STAT_LABELS[trick.stat]} zählt – Karten aufdecken!`
      const chooser = trick.chooserId === me ? 'Du greifst' : `${name(game, trick.chooserId)} greift`
      return `${chooser} mit ${STAT_LABELS[trick.stat]} an${trick.autoPicked ? ' (automatisch)' : ''}`
    }
    if (trick) {
      const gained = cardCount(handMode ? trick.wonCards : trick.gained ?? trick.wonCards - 1)
      const saved = trick.winnerId !== me && playedBy(me)?.special === 'shield' ? 'Dein Schild hat deine Karte gerettet. ' : ''
      if (!saved && trick.winnerId && trick.winnerId !== me && trick.winnerId === game.activeId && !lastTrick) {
        return `${name(game, trick.winnerId)} bekommt ${gained} und wählt als Nächstes.`
      }
      const result = trick.winnerId === null ? 'Alle gespielten Karten wandern in den Topf.'
        : trick.winnerId === me ? `+${gained} für dich.` : `${name(game, trick.winnerId)} bekommt ${gained}.`
      const next = lastTrick ? 'Das war der letzte Stich!'
        : game.activeId === me ? 'Du wählst als Nächstes.' : `${name(game, game.activeId)} wählt als Nächstes.`
      return `${saved || result} ${next}`
    }
    if (laying && handMode?.stat) {
      if (mustLay) return room.laying ? 'Karte gelegt …' : `${STAT_LABELS[handMode.stat]} zählt! Welche Karte legst du?`
      const missing = game.seats.filter((id) => id !== me && inTrick(id) && !laid.includes(id)).map((id) => name(game, id))
      return missing.length > 0 ? `${STAT_LABELS[handMode.stat]} zählt! Warte auf ${missing.length > 2 ? 'die anderen' : missing.join(' und ')} …` : 'Karten werden aufgedeckt …'
    }
    if (handMode && myTurn) return room.picking ? 'Wert angesagt …' : 'Du bist dran! Tippe den Wert an, der zählen soll.'
    if (handMode && !chooserAway) return `${name(game, game.activeId)} sagt gerade einen Wert an\u00a0…`
    if (myTurn) return room.picking ? 'Wert gewählt …' : 'Du bist dran! Mit welchem Wert greifst du an?'
    if (chooserAway) return `${name(game, game.activeId)} ist nicht da – wird gleich automatisch gespielt …`
    return `${name(game, game.activeId)} wählt gerade einen Wert\u00a0…`
  }

  const turnLength = laying ? LAY_MS : reacting ? REACT_MS : TURN_MS
  const timer = waiting && (
    <div
      className={`duel-timer${secondsLeft <= 5 ? ' duel-timer--low' : ''}`}
      style={{ '--progress': `${Math.min(100, (msLeft / turnLength) * 100)}%` } as CSSProperties}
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
    : null)
  const statBrush = (announced || flipped || allIn) && !decided && (
    <span className="duel-announce">
      {announced && <span className="play-brush duel-stat-brush">{STAT_LABELS[announced]}</span>}
      {flipped && <span className="duel-effect special--flip">Niedrigster gewinnt</span>}
      {allIn && <span className="duel-effect special--allin">{sprint ? 'Zählt doppelt' : 'Um 2 Karten'}</span>}
    </span>
  )

  const winnerSide = decided && trick?.winnerId && duel
    ? trick.winnerId === (seated ? me : game.seats[0]) ? ' duel-arena--left' : ' duel-arena--right' : ''

  return (
    <>
      <PlayScreen shellClassName={`duel-shell${handMode ? ' duel-shell--hand' : ''}`}>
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

        <section className={`duel-arena${duel ? '' : handMode ? ' duel-arena--table duel-arena--single' : ' duel-arena--table'}${clash ? ' duel-arena--clash' : ''}${winnerSide}`} aria-label="Spielfeld">
          <div className="duel-stage" aria-hidden="true">
            <span className="duel-stage__sun" />
            <span className="duel-stage__floor" />
            <span className="duel-stage__glow" />
          </div>
          <div className="duel-arena__banner">{banner}{statBrush}{!duel && handMode && timer}</div>
          {duel ? (
            <div className="duel-row">
              {(seated ? [me, rival!] : game.seats).map((id, index) => renderCard(id, index === 0 ? 'left' : 'right'))}
              {clash && <span className="duel-burst" aria-hidden="true" />}
              {timer}
            </div>
          ) : handMode ? (
            <div className="duel-row">
              {(seated ? [me, ...opponents] : game.seats).map((id) => (
                <div key={id} className="duel-seat">{renderCard(id, 'center')}{renderPlate(id)}</div>
              ))}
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
          {show
            ? <PlayedShow key={show.showAt} played={show} all={played} owner={show.playerId === me ? null : name(game, show.playerId)} rules={rules} />
            : stage === 'unlock' && settled?.unlocked && <UnlockShow unlocked={settled.unlocked} me={me} nameOf={(id) => name(game, id)} rules={rules} />}
        </section>

        <p className={`duel-status${myTurn || mustLay ? ' duel-status--mine' : ''}${locked ? ' duel-status--locked' : ''}`} role="status" aria-live="polite">
          {locked ? <span><Lock aria-hidden="true" />{status()}</span> : status()}
        </p>

        {seated && specials && (handMode ? room.handCards.length > 0 : myCount > 0 || myCard) && (
          <div className="special-dock">
            <SpecialBar
              specials={specials}
              me={me}
              rules={rules}
              mayPlay={mayPlaySpecial}
              reacting={mustReact}
              busy={room.reacting}
              announced={announced}
              statValue={(stat) => myCard && !handMode ? myValue(myCard, stat) : null}
              onPlay={room.playSpecial}
            />
            {mustReact && <button type="button" className="special-pass" disabled={room.reacting} onClick={room.pass}>Passen</button>}
          </div>
        )}

        {seated && handMode && room.handCards.length > 0 && (
          <HandTray
            cards={room.handCards}
            stat={announced}
            laidId={trick ? playOf(me)?.card.id ?? null : room.laidCardId}
            locked={locked}
            special={playedBy(me)}
            lowestWins={flipped}
            canAnnounce={myTurn && room.handReady && !room.picking}
            canLay={mustLay && !room.laying}
            onAnnounce={room.pick}
            onLay={room.lay}
            onOpen={(card) => openCards(room.handCards.map((item) => ({ card: item, holder: null })), card.id)}
          />
        )}

        {seated && !handMode && (myCard || myCount > 0) && (
          <div className={`${duel ? 'duel-values' : 'play-stats duel-values--table'}${locked ? ' is-locked' : ''}`} role="group" aria-label="Wert wählen">
            {STAT_KEYS.map((stat) => {
              const chosen = announced === stat
              const mine = myCard ? myValue(myCard, stat) : null
              const boosted = !!myCard && mine !== statValue(myCard, stat)
              const rivalPlay = rival && chosen && compared ? playOf(rival) : null
              const state = `${chosen ? ' is-chosen' : announced ? ' is-dimmed' : ''}${boosted ? ' is-boosted' : ''}${stat === best ? ' is-best' : ''}`
              const shared = { type: 'button' as const, disabled: !myTurn || room.picking || !myCard, onClick: () => room.pick(stat) }
              if (!duel) {
                return <button key={stat} {...shared} className={`play-stat${state}`}><span>{STAT_LABELS[stat]} <StatModifier card={myCard} stat={stat} /></span><b>{mine ?? '–'}</b></button>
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
                  <span>{STAT_LABELS[stat]}<StatModifier card={myCard} stat={stat} /></span>
                  <span className="duel-value__bar"><i style={{ width: meter(rivalPlay?.value ?? null) }} /></span>
                  <b className={rivalPlay ? undefined : 'duel-value__unknown'}>{rivalPlay ? rivalPlay.value : '?'}</b>
                </button>
              )
            })}
          </div>
        )}

        {seated && !handMode && !myCard && myCount === 0 && (
          <p className="play-spectate">Du hast keine Karten mehr. Schau zu, wer gewinnt – die Revanche wartet.</p>
        )}
        {!seated && (
          <p className="play-spectate">Hier läuft gerade eine Runde. Du schaust zu und bist bei der Revanche dabei.</p>
        )}
      </PlayScreen>
      {detail && (
        <CardDetailModal
          slides={detail.slides}
          startId={detail.startId}
          status={myTurn || mustLay ? `Du bist dran – noch ${secondsLeft} s` : undefined}
          onClose={() => setDetail(null)}
        />
      )}
    </>
  )
}
