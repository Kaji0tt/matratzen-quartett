import { useEffect, useState, type CSSProperties } from 'react'
import { Flag, Heart, Lock, LogOut, Skull, WifiOff } from 'lucide-react'
import { AugmentEmblem } from '@/components/room/AugmentEmblem'
import { AugmentIcons, AugmentList } from '@/components/room/AugmentList'
import { BonusSources } from '@/components/room/BonusSources'
import { CardDetailModal, type CollectionCarouselSlide } from '@/components/cards/CardDetailModal'
import { DuelCard, type DuelOutcome } from '@/components/room/DuelCard'
import { MatchScore } from '@/components/room/MatchScore'
import { PlayerAvatar } from '@/components/room/play-art'
import { PlayScreen } from '@/components/room/PlayScreen'
import { SpecialBar } from '@/components/room/SpecialBar'
import { SpecialEmblem } from '@/components/room/SpecialEmblem'
import { PlayedShow, UnlockShow, XrayShow } from '@/components/room/SpecialShow'
import { StatModifier } from '@/components/room/StatModifier'
import { usePlayedSpecial } from '@/hooks/use-played-special'
import { useRevealStage } from '@/hooks/use-reveal-stage'
import { useSeenCards } from '@/hooks/use-seen-cards'
import type { Room } from '@/hooks/use-room'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { AUGMENT_NAMES, augmentNews, groupNews } from '@/lib/augment-texts'
import { rulesFor, valueBonus } from '@/lib/augments'
import { bonusSources } from '@/lib/bonus-sources'
import { winsNeeded } from '@/lib/game-config'
import { describeCondition, signedModifier } from '@/lib/card-condition'
import type { PublicGame } from '@/lib/game-protocol'
import { gameRound, statValue, STAT_KEYS, targetReached, TURN_MS, type StatKey } from '@/lib/quartett-engine'
import { SPECIAL_NAMES, type SpecialRules } from '@/lib/special-texts'
import { ALL_IN_TRICKS, boostedValue, isAllIn, isFlipped, REACT_MS } from '@/lib/specials'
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
  const gained = Object.entries(card.game_bonuses ?? {}).map(([source, bonus]) => ({
    label: AUGMENT_NAMES[source as keyof typeof card.game_bonuses],
    value: STAT_KEYS.filter((stat) => bonus[stat] !== 0).map((stat) => `${STAT_LABELS[stat]} ${signedModifier(bonus[stat])}`).join(', '),
  })).filter(({ value }) => value)
  return [
    ...(holder ? [{ label: 'Gespielt von', value: holder }] : []),
    ...(condition ? [{ label: 'Zustand', value: `${condition.label} · ${condition.description} (${signedModifier(condition.total)} auf alle Werte verteilt)` }] : []),
    ...gained,
    { label: 'Fundort', value: [card.location, card.city].filter(Boolean).join(', ') },
    ...(Number.isNaN(added.getTime()) ? [] : [{ label: 'Im Quartett', value: `seit ${added.toLocaleDateString('de-DE')}` }]),
  ]
}

/** The values of a card as they would count now, where augments change more than its face shows. */
function countingFacts(card: Card, valueOf: (stat: StatKey) => number) {
  const changed = STAT_KEYS.some((stat) => valueOf(stat) !== Math.max(0, card.stats[stat] + (card.stat_modifiers?.[stat] ?? 0)))
  return changed ? [{ label: 'Zählt mit Augments', value: STAT_KEYS.map((stat) => `${STAT_LABELS[stat]} ${valueOf(stat)}`).join(', ') }] : []
}

function meter(value: number | null): string {
  return `${Math.min(Math.max(value ?? 0, 0), MAX_VALUE) / MAX_VALUE * 100}%`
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

/** Won tricks on the way to the target. */
function GoalBar({ tricks, target }: { tricks: number; target: number }) {
  return (
    <span className="duel-goal" role="img" aria-label={`${tricks} von ${target} Stichen`}>
      <Flag />
      <span><i style={{ width: `${Math.min(1, tricks / target) * 100}%` }} /></span>
      <b>{tricks}/{target}</b>
    </span>
  )
}

export function GameScreen({ room, onLeave }: { room: Room; onLeave: () => void }) {
  const game = room.game!
  const me = room.me
  const match = game.match ?? null
  const seated = game.seats.includes(me)
  const players = new Map((room.room?.players ?? []).map((player) => [player.id, player]))
  const online = new Set(room.members.filter((member) => member.online).map((member) => member.id))
  const playing = game.phase === 'playing'
  const reacting = game.phase === 'reacting'
  const waiting = playing || reacting
  const now = useNow(waiting)
  const [showMatch, setShowMatch] = useState(false)
  const [detail, setDetail] = useState<{ slides: CollectionCarouselSlide[]; startId: string } | null>(null)
  const { announcing: xrayShow, seen } = useSeenCards(room.seen, game.round, playing)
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
  // Someone else chooses the value: the own values are greyed out until then.
  const locked = playing && seated && !myTurn && myCount > 0
  // clockOffset = server clock − local clock.
  const msLeft = game.turnEndsAt ? Math.max(0, game.turnEndsAt - (now + room.clockOffset)) : 0
  const secondsLeft = Math.ceil(msLeft / 1000)

  // Special Actions
  // The server already knows what the trick unlocks. Nothing may give it away before the cards decide it.
  const secret = (settled && stage !== 'unlock' && settled.unlocked) || []
  // The own reaction is still secret, so only this screen counts it already.
  const reaction = room.reaction
  const specials = game.specials ? {
    ...game.specials,
    active: reaction ? [...game.specials.active, reaction] : game.specials.active,
    ready: Object.fromEntries(game.seats.map((id) => [id, (game.specials!.ready[id] ?? [])
      .filter((special) => !secret.some((entry) => entry.playerId === id && entry.special === special)
        && !(reaction?.playerId === id && reaction.special === special))])),
    progress: (settled && (!decided || secret.length > 0) && settled.before?.progress) || game.specials.progress,
  } : null
  const played = settled?.specials ?? specials?.active ?? []
  /** What everybody may see: the own secret reaction must not look decided, someone may still flip the mattress back. */
  const shown = settled?.specials ?? game.specials?.active ?? []
  const show = usePlayedSpecial(shown, room.clockOffset)
  const playedBy = (id: string) => played.find((entry) => entry.playerId === id) ?? null
  const rules: SpecialRules = { ...rulesFor(match?.augments[me]), junkUsed: specials?.junkPlayed?.[me] ?? 0 }
  const mustReact = reacting && !!specials?.reactors.includes(me)
  const mayPlaySpecial = !!specials && !playedBy(me) && (myTurn || mustReact)
  const flipped = isFlipped(shown)
  const allIn = isAllIn(shown)

  const playOf = (id: string) => trick?.plays.find((play) => play.playerId === id) ?? null
  const cardOf = (id: string): Card | null => {
    if (trick) return playOf(id)?.card ?? null
    // Röntgenblick shows the others' cards during the own turn.
    return id === me ? room.hand : seen?.[id] ?? null
  }
  const myCard = seated ? cardOf(me) : null
  /** What the augments of a player add to the card on the table; a settled trick counts the pile as it was. */
  const pileOf = (id: string) => (settled?.before?.counts ?? game.counts)[id] ?? 0
  const bonusOf = (id: string, stat: StatKey) => valueBonus(match?.augments[id], stat, pileOf(id))
  const sourcesOf = (id: string, card: Card | null, stat: StatKey | null) => card
    ? bonusSources(card, stat, { augments: match?.augments[id], cards: pileOf(id), played: playedBy(id) }) : []
  const valueOf = (id: string, card: Card, stat: StatKey) => boostedValue(statValue(card, stat) + bonusOf(id, stat), stat, playedBy(id))
  const myValue = (card: Card, stat: StatKey) => valueOf(me, card, stat)
  const opponents = game.seats.filter((id) => id !== me)
  const rival = duel ? opponents[0] : null
  const seenRival = rival && !trick ? seen?.[rival] ?? null : null
  // With the rival's card in sight the best value is the one with the widest lead.
  const lead = (card: Card, stat: StatKey) => (flipped ? -1 : 1) * (myValue(card, stat) - (seenRival ? valueOf(rival!, seenRival, stat) : 0))
  const best = myCard && myTurn ? STAT_KEYS.reduce((top, stat) => lead(myCard, stat) > lead(myCard, top) ? stat : top) : null
  const inTrick = (id: string) => settled ? settled.plays.some((play) => play.playerId === id) : (game.counts[id] ?? 0) > 0

  // The server already counts the running trick. Hold its numbers back until the cards have decided it.
  const pending = settled && !decided ? settled : null
  const cardsOf = (id: string) => {
    if (pending?.before) return (pending.before.counts[id] ?? 0) - (trick ? 1 : 0)
    const played = pending?.plays.some((play) => play.playerId === id) ? 1 : 0
    return (game.counts[id] ?? 0) + played - (pending?.winnerId === id ? pending.wonCards : 0)
  }
  const tricksOf = (id: string) => (pending?.before?.tricks ?? game.tricks)[id] ?? 0
  const startCards = startingCards(game.counts, game.pot, game.seats.length)
  const pot = pending?.before ? pending.before.pot : pending ? (pending.winnerId ? pending.wonCards : game.pot) - pending.plays.length : game.pot

  const outcomeOf = (id: string): DuelOutcome =>
    !decided || !trick ? null : trick.winnerId === null ? 'tie' : trick.winnerId === id ? 'win' : 'lose'

  const openCards = (cards: { card: Card; holder: string | null }[], startId: string) => setDetail({
    startId,
    slides: cards.map(({ card, holder }) => ({ id: card.id, card, owned: true, facts: cardFacts(card, holder) })),
  })
  const openTableCard = (opened: Card) => {
    if (trick) return openCards(trick.plays.map((play) => ({ card: play.card, holder: play.playerId === me ? 'dir' : name(game, play.playerId) })), opened.id)
    if (!seen || opened.id === room.hand?.id) return openCards([{ card: opened, holder: null }], opened.id)
    // Röntgenblick: swipe through the others' cards, with the values as they would count now.
    setDetail({
      startId: opened.id,
      slides: Object.entries(seen).map(([id, card]) => ({
        id: card.id, card, owned: true, facts: [...countingFacts(card, (stat) => valueOf(id, card, stat)), ...cardFacts(card, name(game, id))],
      })),
    })
  }

  const hasAugments = !!match && Object.values(match.augments).some((list) => list.length > 0)
  const roundsLeft = game.roundLimit ? game.roundLimit - gameRound(game) : null
  /** The picked augments stand at the edge of the arena, next to their player's card. */
  const renderSide = (id: string, side: 'left' | 'right') => !!match?.augments[id]?.length && (
    <button type="button" className={`augment-side augment-side--${side}`} aria-haspopup="dialog" onClick={() => setShowMatch(true)}>
      <AugmentIcons augments={match.augments[id]} />
      <span className="sr-only">{id === me ? 'Deine Augments' : `Augments von ${name(game, id)}`} erklären</span>
    </button>
  )
  const announced = settled?.stat ?? specials?.announced ?? null
  const renderCard = (id: string, side: 'left' | 'right' | 'center') => inTrick(id) ? (
    <DuelCard
      // A new round deals new cards instead of turning the old ones back.
      key={`${game.round}-${id}`}
      card={cardOf(id)}
      side={side}
      value={compared ? playOf(id)?.value ?? null : null}
      special={show?.playerId === id ? null : playedBy(id)?.special ?? null}
      sources={sourcesOf(id, cardOf(id), announced)}
      seen={!trick && id !== me && !!seen?.[id]}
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
    const survival = survivalOf(cards, startCards)
    const offline = id !== me && (gone || player?.away || !online.has(id))
    return (
      <div key={id} className={`duel-plate${className}${highlightId === id ? ' duel-plate--active' : ''}${!inTrick(id) || gone ? ' duel-plate--out' : ''} duel-plate--${survival === 'out' ? 'dead' : survival}`}>
        <PlayerAvatar id={id} name={name(game, id)} small />
        <span className="duel-plate__text">
          <span className="duel-plate__name">
            {offline && <WifiOff role="img" aria-label={gone ? 'hat das Spiel verlassen' : 'offline'} />}
            <strong>{id === me ? 'Du' : name(game, id)}</strong>
            {match && <MatchScore wins={match.wins[id]} compact />}
            <span>· {cards}<span className={duel && !match ? undefined : 'sr-only'}> {cards === 1 ? 'Karte' : 'Karten'}</span></span>
          </span>
          <LifeBar cards={cards} start={startCards} survival={survival} />
          {!duel && id !== me && <AugmentIcons augments={match?.augments[id]} />}
          {game.targetTricks && <GoalBar tricks={tricksOf(id)} target={game.targetTricks} />}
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

  const chooserAway = players.get(game.activeId)?.away || players.get(game.activeId)?.left
  const lastTrick = (game.targetTricks ? targetReached(game) || (!!game.roundLimit && gameRound(game) >= game.roundLimit) : game.round >= game.maxRounds)
    || game.seats.filter((id) => (game.counts[id] ?? 0) > 0).length <= 1

  const status = () => {
    if (settled && !trick) return 'Gleich werden die Karten aufgedeckt …'
    if (reacting && announced) {
      const attack = `${game.activeId === me ? 'Du greifst' : `${name(game, game.activeId)} greift`} mit ${STAT_LABELS[announced]} an`
      if (mustReact) return `${attack}. Wähle verdeckt eine Special Action oder passe.`
      const others = (specials?.reactors ?? []).map((id) => name(game, id))
      if (reaction) return `Deine Aktion bleibt verdeckt, bis alle gewählt haben${others.length > 0 ? `. Es fehlt noch: ${others.join(', ')}` : ''} …`
      return others.length > 0 ? `${attack}. ${others.length > 2 ? 'Die anderen können' : `${others.join(' und ')} ${others.length > 1 ? 'können' : 'kann'}`} noch reagieren …` : `${attack} …`
    }
    if (trick && !decided) {
      const chooser = trick.chooserId === me ? 'Du greifst' : `${name(game, trick.chooserId)} greift`
      return `${chooser} mit ${STAT_LABELS[trick.stat]} an${trick.autoPicked ? ' (automatisch)' : ''}`
    }
    if (trick) {
      const gained = cardCount(trick.gained ?? trick.wonCards - 1)
      const saved = trick.winnerId !== me && playedBy(me)?.special === 'shield' ? 'Dein Schild hat deine Karte gerettet.' : ''
      const denied = trick.winnerId !== null && trick.points === 0
      if (!saved && !denied && trick.winnerId && trick.winnerId !== me && trick.winnerId === game.activeId && !lastTrick) {
        return `${name(game, trick.winnerId)} bekommt ${gained} und wählt als Nächstes.`
      }
      const counts = !denied && trick.winnerId && isAllIn(played) ? ` Zählt als ${ALL_IN_TRICKS} Stiche.` : ''
      const result = trick.winnerId === null ? 'Alle gespielten Karten wandern in den Topf.'
        : trick.winnerId === me ? `+${gained} für dich.` : `${name(game, trick.winnerId)} bekommt ${gained}.`
      const winner = trick.winnerId === me ? 'dich' : name(game, trick.winnerId ?? '')
      const held = saved ? `Dein Schild hält: Karte gerettet, kein Stich für ${winner}.`
        : trick.gained ? `+${gained} für ${winner}, aber kein Stich.` : `Der Schild hält: kein Stich für ${winner}.`
      const next = lastTrick ? 'Das war der letzte Stich!'
        : game.activeId === me ? 'Du wählst als Nächstes.' : `${name(game, game.activeId)} wählt als Nächstes.`
      return `${denied ? held : saved || result}${counts} ${next}`
    }
    const watchers = (game.watchers ?? []).filter((id) => id !== me).map((id) => name(game, id))
    const watched = watchers.length > 0 && `${watchers.join(' und ')} ${watchers.length > 1 ? 'haben' : 'hat'} Röntgenblick und ${watchers.length > 1 ? 'sehen' : 'sieht'} ${seated ? 'deine Karte' : 'die Karten'}`
    if (myTurn && room.seen) return duel ? 'Röntgenblick! Du siehst, was die anderen haben.' : 'Röntgenblick! Tippe die Karten an und sieh dir ihre Werte an.'
    const skippers = (game.skippers ?? []).filter((id) => id !== me)
    if (!myTurn && skippers.includes(game.activeId)) return `${name(game, game.activeId)} hat eine Karte nach unten gelegt und wählt\u00a0…`
    if (room.seen) return `Röntgenblick! ${duel ? '' : 'Tippe die Karten an. '}${name(game, game.activeId)} wählt gerade einen Wert\u00a0…`
    if (watched && !(myTurn && room.picking)) return myTurn ? `Du bist dran! ${watched}.` : `${watched}\u00a0…`
    if (myTurn && skippers.length > 0 && !room.picking) return `Du bist dran! ${skippers.map((id) => name(game, id)).join(' und ')} ${skippers.length > 1 ? 'haben' : 'hat'} eine Karte nach unten gelegt.`
    if (myTurn) return room.picking ? 'Wert gewählt …' : 'Du bist dran! Mit welchem Wert greifst du an?'
    if (chooserAway) return `${name(game, game.activeId)} ist nicht da – wird gleich automatisch gespielt …`
    return `${name(game, game.activeId)} wählt gerade einen Wert\u00a0…`
  }

  const turnLength = reacting ? REACT_MS : TURN_MS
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

  const verdict = !trick ? '' : trick.winnerId === null ? 'Gleichstand!' : trick.points === 0 ? 'Schild hält!' : trick.winnerId === me ? 'Dein Stich!' : `${name(game, trick.winnerId)} sticht!`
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
      {allIn && <span className="duel-effect special--allin">2 Karten, {ALL_IN_TRICKS} Stiche</span>}
    </span>
  )

  const winnerSide = decided && trick?.winnerId && duel
    ? trick.winnerId === (seated ? me : game.seats[0]) ? ' duel-arena--left' : ' duel-arena--right' : ''

  return (
    <>
      <PlayScreen shellClassName="duel-shell">
        <header className="play-topbar">
          <button type="button" className="play-icon-button" aria-label="Spiel verlassen" onClick={onLeave}><LogOut aria-hidden="true" /></button>
          {match
            ? <button type="button" className="duel-mode duel-mode--match" aria-haspopup="dialog" title="Stand und Augments" onClick={() => setShowMatch(true)}>Spiel {match.number} von {match.bestOf ?? 7}<small className={roundsLeft !== null && roundsLeft < 5 ? 'is-low' : undefined}>{game.roundLimit ? `Runde ${gameRound(game)} / ${game.roundLimit}` : 'Stand und Augments'}</small></button>
            : <span className="duel-mode">{game.targetTricks ? `Ziel: ${game.targetTricks} Stiche` : `Runde ${game.round} / ${game.maxRounds}`}</span>}
          <span className={`duel-pot${pot > 0 ? ' duel-pot--filled' : ''}`}>Topf {pot}</span>
        </header>

        {duel && (
          <div className="duel-plates">
            {(seated ? [me, rival!] : game.seats).map((id, index) => renderPlate(id, index === 1 ? ' duel-plate--right' : ''))}
          </div>
        )}

        <section className={`duel-arena${duel ? '' : ' duel-arena--table'}${hasAugments ? ' duel-arena--sided' : ''}${clash ? ' duel-arena--clash' : ''}${winnerSide}`} aria-label="Spielfeld">
          <div className="duel-stage" aria-hidden="true">
            <span className="duel-stage__sun" />
            <span className="duel-stage__floor" />
            <span className="duel-stage__glow" />
          </div>
          {duel && renderSide((seated ? me : game.seats[0]), 'left')}
          {duel && renderSide((seated ? rival! : game.seats[1]), 'right')}
          {!duel && seated && renderSide(me, 'left')}
          <div className="duel-arena__banner">{banner}{statBrush}</div>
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
          {decided && stage !== 'unlock' && !!trick?.augments?.length && (
            <div className="augment-news" role="status">
              {groupNews(trick.augments.map(({ playerId, augment }) => ({
                augment, who: playerId === me ? 'Du' : name(game, playerId), text: augmentNews(augment, match?.augments[playerId]),
              }))).map(({ augment, who, text }) => (
                <span key={`${augment}-${text}`} className={`augment--${augment}`}>
                  <AugmentEmblem augment={augment} /><span>{who}: <b>{text}</b></span>
                </span>
              ))}
            </div>
          )}
          {show
            ? <PlayedShow key={show.showAt} played={show} all={played} owner={show.playerId === me ? null : name(game, show.playerId)} onTurn={show.playerId === highlightId} />
            : xrayShow ? <XrayShow key={game.round} />
            : stage === 'unlock' && settled?.unlocked && <UnlockShow unlocked={settled.unlocked} me={me} nameOf={(id) => name(game, id)} rules={rules} />}
        </section>

        <p className={`duel-status${myTurn ? ' duel-status--mine' : ''}${locked ? ' duel-status--locked' : ''}`} role="status" aria-live="polite">
          {locked ? <span><Lock aria-hidden="true" />{status()}</span> : status()}
        </p>

        {seated && specials && (myCount > 0 || myCard) && (
          <div className="special-dock">
            <SpecialBar
              specials={specials}
              me={me}
              rules={rules}
              mayPlay={mayPlaySpecial}
              reacting={mustReact}
              busy={room.reacting}
              announced={announced}
              statValue={(stat) => myCard ? myValue(myCard, stat) : null}
              onPlay={room.playSpecial}
            />
            {mustReact && <button type="button" className="special-pass" disabled={room.reacting} onClick={room.pass}>Passen</button>}
          </div>
        )}

        {room.canSkip && (
          <button type="button" className="augment-skip" disabled={room.skipping || room.picking} onClick={room.skip}>
            <AugmentEmblem augment="sidesleeper" />Karte nach unten legen
          </button>
        )}

        {seated && (myCard || myCount > 0) && (
          <div className={`${duel ? 'duel-values' : 'play-stats duel-values--table'}${locked ? ' is-locked' : ''}${locked && seen ? ' is-watching' : ''}`} role="group" aria-label="Wert wählen">
            {STAT_KEYS.map((stat) => {
              const chosen = announced === stat
              const mine = myCard ? myValue(myCard, stat) : null
              const boosted = !!myCard && mine !== statValue(myCard, stat) + bonusOf(me, stat)
              const rivalPlay = rival && chosen && compared ? playOf(rival) : null
              const rivalValue = rivalPlay?.value ?? (seenRival ? valueOf(rival!, seenRival, stat) : null)
              const state = `${chosen ? ' is-chosen' : announced ? ' is-dimmed' : ''}${boosted ? ' is-boosted' : ''}${stat === best ? ' is-best' : ''}`
              const shared = { type: 'button' as const, disabled: !myTurn || room.picking || !myCard, onClick: () => room.pick(stat) }
              if (!duel) {
                return <button key={stat} {...shared} className={`play-stat${state}`}><span>{STAT_LABELS[stat]} <StatModifier card={myCard} stat={stat} /><BonusSources sources={sourcesOf(me, myCard, stat)} /></span><b>{mine ?? '–'}</b></button>
              }
              return (
                <button
                  key={stat}
                  {...shared}
                  className={`duel-value${state}`}
                  aria-label={`${STAT_LABELS[stat]}: dein Wert ${mine ?? 'wird geladen'}${rivalValue !== null ? `, ${name(game, rival!)} hat ${rivalValue}` : ''}`}
                >
                  <b>{mine ?? '–'}</b>
                  <span className="duel-value__bar duel-value__bar--mine"><i style={{ width: meter(mine) }} /></span>
                  <span>{STAT_LABELS[stat]}<StatModifier card={myCard} stat={stat} /><BonusSources sources={sourcesOf(me, myCard, stat)} /></span>
                  <span className="duel-value__bar"><i style={{ width: meter(rivalValue) }} /></span>
                  <b className={rivalValue !== null ? undefined : 'duel-value__unknown'}>{rivalValue ?? '?'}</b>
                </button>
              )
            })}
          </div>
        )}

        {seated && !myCard && myCount === 0 && (
          <p className="play-spectate">Du hast keine Karten mehr. Schau zu, wer gewinnt – {match ? 'im nächsten Spiel bist du wieder dabei.' : 'die Revanche wartet.'}</p>
        )}
        {!seated && (
          <p className="play-spectate">Hier läuft gerade eine Runde. Du schaust zu und bist bei der Revanche dabei.</p>
        )}
      </PlayScreen>
      {match && (
        <Dialog open={showMatch} onOpenChange={setShowMatch}>
          <DialogContent className="play-name-dialog match-sheet">
            <DialogTitle className="play-name-dialog__title">Spiel {match.number} von {match.bestOf ?? 7}</DialogTitle>
            <DialogDescription>Wer zuerst {winsNeeded(match.bestOf ?? 7)} Spiele gewinnt, gewinnt das Match. {game.targetTricks} Stiche gewinnen ein Spiel{game.roundLimit ? `, nach ${game.roundLimit} Runden die meisten` : ''}.</DialogDescription>
            {game.seats.map((id) => (
              <section key={id}>
                <h3>{id === me ? 'Du' : name(game, id)}<MatchScore wins={match.wins[id]} bestOf={match.bestOf} /></h3>
                <AugmentList augments={match.augments[id]} />
              </section>
            ))}
          </DialogContent>
        </Dialog>
      )}
      {detail && (
        <CardDetailModal
          slides={detail.slides}
          startId={detail.startId}
          status={myTurn ? `Du bist dran – noch ${secondsLeft} s` : undefined}
          onClose={() => setDetail(null)}
        />
      )}
    </>
  )
}
