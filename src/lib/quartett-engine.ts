import type { Card, CardStats } from '../types/index.ts'
import {
  boostedValue, HIGH_VALUE, isAllIn, isFlipped, JUNK_BONUS, junkBonus, REACT_MS, SPECIAL_IDS, SPECIAL_SHOW_MS, specialGoal, UNLOCK_SHOW_MS, WIDE_GAP,
  type PlayedSpecial, type SpecialId, type UnlockedSpecial,
} from './specials.ts'

/**
 * Pure, deterministic Quartett rules for 2–4 players.
 *
 * The room host is the only one who runs these functions; every other client
 * renders the resulting state. Nothing here touches the network or the clock
 * directly, so the rules can be unit-tested and replayed.
 */

export type StatKey = keyof CardStats

export const STAT_KEYS: readonly StatKey[] = ['witterung', 'flecken', 'ambiente', 'komfort', 'charakter']
export const TURN_MS = 25_000
export const REVEAL_MS = 3_800
/** Hand mode: time for everyone to lay a card after the stat was announced. */
export const LAY_MS = 20_000
/** Hand mode: cards each player can choose from. */
export const HAND_SIZE = 3
export const MIN_PLAYERS = 2
export const MAX_PLAYERS = 4

export interface QuartettPlayer {
  id: string
  name: string
}

export interface TrickPlay {
  playerId: string
  cardId: string
  /** Counts for the trick, Special Actions included. */
  value: number
}

export interface TrickResult {
  round: number
  stat: StatKey
  chooserId: string
  plays: TrickPlay[]
  /** null when the highest value was tied: the cards go into the pot. */
  winnerId: string | null
  /** Cards the winner took, pot included. */
  wonCards: number
  autoPicked: boolean
  /** Everything below is missing in tricks played before Special Actions existed. */
  /** Cards the winner took from others or the pot. */
  gained?: number
  /** Special Actions played in this trick. */
  specials?: PlayedSpecial[]
  unlocked?: UnlockedSpecial[]
  /** The reveal waits this long, until the last Special Action has been shown. */
  introMs?: number
  /** Length of the whole reveal, intro included. */
  revealMs?: number
  /** Score before the trick, so the screen can hold the new one back until the cards are decided. */
  before?: { counts: Record<string, number>; tricks: Record<string, number>; won: Record<string, number> | null; pot: number; progress: SpecialProgress | null }
}

export interface QuartettState {
  /**
   * laying: hand mode only, the stat is announced and everyone lays a card face down.
   * reacting: other modes, the stat is announced and others may answer with a Special Action.
   */
  phase: 'playing' | 'reacting' | 'laying' | 'reveal' | 'finished'
  seats: string[]
  players: Record<string, QuartettPlayer>
  cards: Record<string, Card>
  /** Top of the pile is index 0. */
  piles: Record<string, string[]>
  pot: string[]
  activeId: string
  round: number
  maxRounds: number
  /** Sprint mode: the first player to win this many tricks wins. null = play for all cards. */
  targetTricks: number | null
  tricks: Record<string, number>
  lastTrick: TrickResult | null
  /** Epoch ms at which the active player's turn is auto-played. */
  turnEndsAt: number | null
  /** Epoch ms at which the reveal ends and the next round starts. */
  revealEndsAt: number | null
  /** Player ids, best first. Only set once the game is finished. */
  ranking: string[]
  /** Identifies one game for its rewards; games started before rewards existed have none. */
  id?: string
  /** Only set in hand mode; the first HAND_SIZE cards of a pile are that player's hand. */
  handMode?: HandModeState | null
  /** Missing in games without Special Actions. */
  specials?: SpecialsState | null
}

/** Current streaks of one player. */
export interface SpecialStreaks {
  /** Own announced values above HIGH_VALUE in a row; unlocks `shield` for the opponents. */
  high: number
  /** Tricks lost by at least WIDE_GAP. Missing in games started before this rule. */
  flip?: number
  junk: number
  allin: number
  shot: number
}

export interface SpecialsState {
  /** Unlocked and not played yet, at most one of each. */
  ready: Record<string, SpecialId[]>
  streaks: Record<string, SpecialStreaks>
  /** Sperrmüll each player has played. Missing in games started before it was counted per player. */
  junkPlayed?: Record<string, number>
  /** Played in the running trick, at most one per player. */
  active: PlayedSpecial[]
  /** Reaction window: the announced stat and who does not want to react. */
  announced: { stat: StatKey; autoPicked: boolean } | null
  passed: string[]
}

export interface HandModeState {
  /** The stat announced for the running trick. */
  stat: StatKey | null
  autoPicked: boolean
  /** Card ids laid face down in the running trick. */
  laid: Record<string, string>
  /** Cards captured so far. They never return to the piles. */
  won: Record<string, number>
}

/** How far every player is towards each Special Action. */
export type SpecialProgress = Record<string, Record<SpecialId, number>>

export type Random = () => number

export function shuffle<T>(items: readonly T[], random: Random = Math.random): T[] {
  const result = [...items]
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1))
    ;[result[index], result[swap]] = [result[swap], result[index]]
  }
  return result
}

export function statValue(card: Card, stat: StatKey): number {
  return Math.max(0, card.stats[stat] + (card.stat_modifiers?.[stat] ?? 0))
}

export function createGame(
  players: QuartettPlayer[],
  deck: Card[],
  { maxRounds = 30, targetTricks = null, handMode = false, specials = false, now = 0, random = Math.random, startingPlayerId, hands }: {
    maxRounds?: number
    targetTricks?: number | null
    handMode?: boolean
    specials?: boolean
    now?: number
    random?: Random
    startingPlayerId?: string
    /** Fixed cards per player instead of dealing from `deck`; ids must differ across all of them. */
    hands?: Record<string, Card[]>
  } = {},
): QuartettState {
  if (players.length < MIN_PLAYERS) throw new Error(`Für ein Spiel braucht es mindestens ${MIN_PLAYERS} Spieler:innen.`)
  if (players.length > MAX_PLAYERS) throw new Error(`An einem Tisch haben höchstens ${MAX_PLAYERS} Spieler:innen Platz.`)
  if (new Set(players.map((player) => player.id)).size !== players.length) throw new Error('Jede:r Spieler:in darf nur einmal am Tisch sitzen.')

  const seats = players.map((player) => player.id)
  const source = hands ? seats.flatMap((id) => hands[id] ?? []) : deck
  const uniqueDeck = [...new Map(source.map((card) => [card.id, card])).values()]
  if (hands && uniqueDeck.length !== source.length) throw new Error('Jede Karte darf nur einmal im Spiel sein.')
  const perPlayer = hands ? Math.min(...seats.map((id) => hands[id]?.length ?? 0)) : Math.floor(uniqueDeck.length / players.length)
  if (perPlayer < 2) throw new Error('Das Deck hat zu wenige Karten für diese Runde.')

  // Interleaved, so the round-robin below gives everyone their own cards back.
  const dealt = hands
    ? Array.from({ length: perPlayer }, (_, index) => seats.map((id) => hands[id][index])).flat()
    : shuffle(uniqueDeck, random).slice(0, perPlayer * players.length)
  const piles: Record<string, string[]> = Object.fromEntries(seats.map((id) => [id, []]))
  dealt.forEach((card, index) => piles[seats[index % seats.length]].push(card.id))

  return {
    phase: 'playing',
    seats,
    players: Object.fromEntries(players.map((player) => [player.id, { ...player }])),
    cards: Object.fromEntries(dealt.map((card) => [card.id, card])),
    piles,
    pot: [],
    activeId: startingPlayerId && seats.includes(startingPlayerId) ? startingPlayerId : seats[0],
    round: 1,
    // Captured cards are not played again in hand mode, so the deal decides the length.
    maxRounds: handMode ? Math.min(maxRounds, perPlayer) : maxRounds,
    targetTricks,
    tricks: Object.fromEntries(seats.map((id) => [id, 0])),
    lastTrick: null,
    turnEndsAt: now + TURN_MS,
    revealEndsAt: null,
    ranking: [],
    handMode: handMode
      ? { stat: null, autoPicked: false, laid: {}, won: Object.fromEntries(seats.map((id) => [id, 0])) }
      : null,
    specials: specials
      ? {
        ready: Object.fromEntries(seats.map((id) => [id, []])),
        streaks: Object.fromEntries(seats.map((id) => [id, { high: 0, flip: 0, junk: 0, allin: 0, shot: 0 }])),
        junkPlayed: {}, active: [], announced: null, passed: [],
      }
      : null,
  }
}

export function alivePlayers(state: QuartettState): string[] {
  return state.seats.filter((id) => state.piles[id].length > 0)
}

export function topCard(state: QuartettState, playerId: string): Card | null {
  const cardId = state.piles[playerId]?.[0]
  return cardId ? state.cards[cardId] : null
}

/** The cards a player may choose from: the hand in hand mode, otherwise the top card. */
export function handCards(state: QuartettState, playerId: string): Card[] {
  return (state.piles[playerId] ?? []).slice(0, state.handMode ? HAND_SIZE : 1).map((id) => state.cards[id])
}

/** The strongest card for a stat. */
export function bestCard(cards: readonly Card[], stat: StatKey): Card {
  return cards.reduce((best, card) => statValue(card, stat) > statValue(best, stat) ? card : best)
}

/** The stat an automatic turn uses: the strongest value of the active card. */
export function bestStat(card: Card): StatKey {
  return STAT_KEYS.reduce((best, stat) => statValue(card, stat) > statValue(card, best) ? stat : best, STAT_KEYS[0])
}

export function isSprint(state: QuartettState): boolean {
  return typeof state.targetTricks === 'number' && state.targetTricks > 0
}

/** The player who reached the sprint target, if any. */
export function sprintWinner(state: QuartettState): string | null {
  if (!isSprint(state)) return null
  return state.seats.find((id) => state.tricks[id] >= state.targetTricks!) ?? null
}

/**
 * What decides the ranking, most important first.
 * Classic: cards, then tricks. Hand mode: captured cards, then tricks. Sprint: tricks, then cards – except that a player who
 * took every card before anyone reached the target still wins.
 */
function rankKey(state: QuartettState, id: string): number[] {
  const cards = state.piles[id].length
  const tricks = state.tricks[id]
  if (state.handMode) return [state.handMode.won[id] ?? 0, tricks]
  if (!isSprint(state)) return [cards, tricks]
  const alive = alivePlayers(state)
  const lastStanding = !sprintWinner(state) && alive.length === 1 && alive[0] === id ? 1 : 0
  return [lastStanding, tricks, cards]
}

function compareKeys(a: number[], b: number[]): number {
  for (let index = 0; index < a.length; index += 1) if (a[index] !== b[index]) return b[index] - a[index]
  return 0
}

export function rankPlayers(state: QuartettState): string[] {
  return [...state.seats].sort((a, b) =>
    compareKeys(rankKey(state, a), rankKey(state, b)) || state.seats.indexOf(a) - state.seats.indexOf(b))
}

/** Players who share first place (more than one only after a round-limit draw). */
export function winners(state: QuartettState): string[] {
  if (state.phase !== 'finished' || state.ranking.length === 0) return []
  const first = rankKey(state, state.ranking[0])
  return state.ranking.filter((id) => compareKeys(rankKey(state, id), first) === 0)
}

function nextAlive(state: QuartettState, fromId: string, piles: Record<string, string[]>): string {
  const start = state.seats.indexOf(fromId)
  for (let step = 1; step <= state.seats.length; step += 1) {
    const candidate = state.seats[(start + step) % state.seats.length]
    if (piles[candidate].length > 0) return candidate
  }
  return fromId
}

export class QuartettMoveError extends Error {}

function assertMayChoose(state: QuartettState, playerId: string, stat: StatKey) {
  if (state.phase !== 'playing') throw new QuartettMoveError('Gerade wird kein Wert gewählt.')
  if (playerId !== state.activeId) throw new QuartettMoveError('Du bist gerade nicht dran.')
  if (!STAT_KEYS.includes(stat)) throw new QuartettMoveError('Diesen Wert gibt es nicht.')
}

function activeSpecials(state: QuartettState): PlayedSpecial[] {
  return state.specials?.active ?? []
}

function trickPlay(state: QuartettState, playerId: string, cardId: string, stat: StatKey): TrickPlay {
  const played = activeSpecials(state).find((entry) => entry.playerId === playerId)
  return { playerId, cardId, value: boostedValue(statValue(state.cards[cardId], stat), stat, played) }
}

/** null when the deciding value is shared. */
function trickWinner(plays: TrickPlay[], lowestWins: boolean): string | null {
  const values = plays.map((play) => play.value)
  const deciding = lowestWins ? Math.min(...values) : Math.max(...values)
  const leaders = plays.filter((play) => play.value === deciding)
  return leaders.length === 1 ? leaders[0].playerId : null
}

/** Milliseconds until every played Special Action has been shown. */
function showTimeLeft(state: QuartettState, now: number): number {
  return Math.max(0, ...activeSpecials(state).map((entry) => entry.showAt + SPECIAL_SHOW_MS - now))
}

/** Ends a trick in every mode: compares the laid cards, moves them and counts the streaks. */
function settleTrick(state: QuartettState, stat: StatKey, laid: Record<string, string>, autoPicked: boolean, now: number): QuartettState {
  const { handMode } = state
  const active = activeSpecials(state)
  const contenders = alivePlayers(state)
  const plays = contenders.map((id) => trickPlay(state, id, laid[id], stat))
  const winnerId = trickWinner(plays, isFlipped(active))
  const allIn = isAllIn(active)

  const piles: Record<string, string[]> = Object.fromEntries(state.seats.map((id) => [id, [...state.piles[id]]]))
  const won = handMode ? { ...handMode.won } : null
  /** What each player loses if they do not win the trick, or puts into the pot. */
  const stakes: Record<string, string[]> = {}
  let shielded = false
  for (const id of contenders) {
    // All In: the card that would come next is at stake too. Whoever has none only risks the played one.
    const extra = allIn ? piles[id].splice(handMode ? HAND_SIZE : 1, 1) : []
    if (handMode) {
      // The next pile card takes the free place, so the other hand cards keep their position.
      const drawn = piles[id].splice(HAND_SIZE, 1)
      piles[id].splice(piles[id].indexOf(laid[id]), 1, ...drawn)
    } else {
      piles[id].shift()
    }
    const protectedCard = id !== winnerId && active.some((entry) => entry.playerId === id && entry.special === 'shield')
    if (protectedCard) {
      shielded = true
      if (won) won[id] += 1
      else piles[id].push(laid[id])
    }
    stakes[id] = protectedCard ? extra : [laid[id], ...extra]
  }

  let pot = [...state.pot]
  let wonCards = 0
  let gained = 0
  const tricks = { ...state.tricks }
  if (winnerId) {
    // Winner's own card first, so the order in their pile stays readable.
    const loot = [...stakes[winnerId], ...contenders.filter((id) => id !== winnerId).flatMap((id) => stakes[id]), ...pot]
    wonCards = loot.length
    gained = loot.length - stakes[winnerId].length
    if (won) won[winnerId] += wonCards
    else piles[winnerId].push(...loot)
    // Sprint counts tricks, so there the stake is two of them and the shield saves one.
    tricks[winnerId] += isSprint(state) ? (allIn ? 2 : 1) - (shielded ? 1 : 0) : 1
    pot = []
  } else {
    pot.push(...contenders.flatMap((id) => stakes[id]))
  }

  const preferredNext = winnerId ?? state.activeId
  const settled: QuartettState = {
    ...state,
    phase: 'reveal',
    piles,
    pot,
    tricks,
    activeId: piles[preferredNext].length > 0 ? preferredNext : nextAlive(state, preferredNext, piles),
    handMode: handMode && { ...handMode, won: won! },
    turnEndsAt: null,
  }
  const { specials, unlocked } = countStreaks(settled, state.activeId, stat, laid, plays, winnerId)
  const introMs = showTimeLeft(state, now)
  const revealMs = introMs + REVEAL_MS + (unlocked.length > 0 ? UNLOCK_SHOW_MS : 0)
  return {
    ...settled,
    specials,
    lastTrick: {
      round: state.round, stat, chooserId: state.activeId, plays, winnerId, wonCards, autoPicked,
      gained, specials: active, unlocked, introMs, revealMs,
      before: {
        counts: Object.fromEntries(state.seats.map((id) => [id, state.piles[id].length])),
        tricks: state.tricks, won: handMode?.won ?? null, pot: state.pot.length,
        progress: state.specials ? allSpecialProgress(state) : null,
      },
    },
    revealEndsAt: now + revealMs,
  }
}

/** Updates everyone's streaks after a trick and unlocks what they earned. */
function countStreaks(
  state: QuartettState, chooserId: string, stat: StatKey, laid: Record<string, string>, plays: TrickPlay[], winnerId: string | null,
): { specials: SpecialsState | null | undefined; unlocked: UnlockedSpecial[] } {
  const { specials } = state
  if (!specials) return { specials, unlocked: [] }
  const streaks = Object.fromEntries(Object.entries(specials.streaks).map(([id, streak]) => [id, { ...streak }]))
  const ready = Object.fromEntries(Object.entries(specials.ready).map(([id, list]) => [id, [...list]]))
  const unlocked: UnlockedSpecial[] = []
  const over = isDecided(state)
  const unlock = (playerId: string, special: SpecialId) => {
    // After the last trick, or with nothing left to play, it would be an empty promise.
    if (over || state.piles[playerId].length === 0 || ready[playerId].includes(special)) return
    ready[playerId].push(special)
    unlocked.push({ playerId, special })
  }
  /** Streaks only grow while that action is not waiting to be played already. */
  const count = (playerId: string, special: Exclude<SpecialId, 'shield' | 'flip'>, met: boolean) => {
    const streak = streaks[playerId]
    if (special === 'junk' && junkPlayed(specials, playerId) >= JUNK_BONUS.length) return
    streak[special] = met && !ready[playerId].includes(special) ? streak[special] + 1 : 0
    if (streak[special] < specialGoal(special, !!state.handMode)) return
    streak[special] = 0
    unlock(playerId, special)
  }

  const chooser = streaks[chooserId]
  // The printed value counts, not one raised by a Special Action.
  chooser.high = statValue(state.cards[laid[chooserId]], stat) > HIGH_VALUE ? chooser.high + 1 : 0
  if (chooser.high >= specialGoal('shield', !!state.handMode)) {
    chooser.high = 0
    for (const id of state.seats) if (id !== chooserId) unlock(id, 'shield')
  }
  const winningValue = plays.find((play) => play.playerId === winnerId)?.value
  for (const { playerId, value } of plays) {
    const lost = winnerId !== null && winnerId !== playerId
    count(playerId, 'allin', winnerId === playerId)
    count(playerId, 'junk', lost)
    count(playerId, 'shot', lost)
    // The values as compared, Special Actions included. Closer tricks in between do not reset it.
    if (winningValue === undefined || Math.abs(winningValue - value) < WIDE_GAP || ready[playerId].includes('flip')) continue
    const streak = streaks[playerId]
    streak.flip = (streak.flip ?? 0) + 1
    if (streak.flip < specialGoal('flip', !!state.handMode)) continue
    streak.flip = 0
    unlock(playerId, 'flip')
  }
  return { specials: { ...specials, streaks, ready }, unlocked }
}

/** How many Sperrmüll a player has played in this game. */
function junkPlayed(specials: SpecialsState, playerId: string): number {
  return specials.junkPlayed?.[playerId] ?? 0
}

/** How far a player is towards each Special Action. */
export function specialProgress(state: QuartettState, playerId: string): Record<SpecialId, number> {
  const streaks = state.specials?.streaks ?? {}
  const { flip = 0, junk = 0, allin = 0, shot = 0 } = streaks[playerId] ?? {}
  const shield = Math.max(0, ...state.seats.filter((id) => id !== playerId).map((id) => streaks[id]?.high ?? 0))
  return { shield, flip, junk, allin, shot }
}

export function allSpecialProgress(state: QuartettState): SpecialProgress {
  return Object.fromEntries(state.seats.map((id) => [id, specialProgress(state, id)]))
}

/** Reaction window: players who hold a Special Action and have neither played one nor passed. */
export function pendingReactors(state: QuartettState): string[] {
  const { specials } = state
  if (state.phase !== 'reacting' || !specials) return []
  return alivePlayers(state).filter((id) => id !== state.activeId && specials.ready[id].length > 0
    && !specials.passed.includes(id) && !specials.active.some((entry) => entry.playerId === id))
}

/** Whoever is on turn plays before announcing, the others after it; in hand mode until their own card lies. */
export function mayPlaySpecial(state: QuartettState, playerId: string): boolean {
  if (!state.specials || state.specials.active.some((entry) => entry.playerId === playerId)) return false
  if (state.phase === 'playing') return playerId === state.activeId
  if (state.phase === 'laying') return missingLayers(state).includes(playerId)
  return pendingReactors(state).includes(playerId)
}

export function playSpecial(
  state: QuartettState, playerId: string, special: SpecialId, { stat, now = 0 }: { stat?: StatKey; now?: number } = {},
): QuartettState {
  const { specials } = state
  if (!specials || !mayPlaySpecial(state, playerId)) throw new QuartettMoveError('Gerade kannst du keine Special Action einsetzen.')
  if (!SPECIAL_IDS.includes(special) || !specials.ready[playerId].includes(special)) throw new QuartettMoveError('Diese Special Action hast du noch nicht freigeschaltet.')

  const entry: PlayedSpecial = { playerId, special, showAt: now + showTimeLeft(state, now) }
  const used = junkPlayed(specials, playerId)
  const ready = { ...specials.ready, [playerId]: specials.ready[playerId].filter((id) => id !== special) }
  if (special === 'junk') {
    // Once a stat is announced, only that one can still be raised.
    const target = specials.announced?.stat ?? (state.phase === 'laying' ? state.handMode?.stat : null) ?? stat
    if (!target || !STAT_KEYS.includes(target)) throw new QuartettMoveError('Wähle den Wert, den der Sperrmüll erhöhen soll.')
    entry.stat = target
    entry.amount = junkBonus(used)
  }
  const played = special === 'junk' ? { ...specials.junkPlayed, [playerId]: used + 1 } : specials.junkPlayed
  return endReactions({ ...state, specials: { ...specials, ready, junkPlayed: played, active: [...specials.active, entry] } }, now)
}

/** Reaction window: this player lets the trick go on without a Special Action. */
export function passReaction(state: QuartettState, playerId: string, { now = 0 }: { now?: number } = {}): QuartettState {
  if (!pendingReactors(state).includes(playerId)) throw new QuartettMoveError('Gerade gibt es nichts zu passen.')
  return endReactions({ ...state, specials: { ...state.specials!, passed: [...state.specials!.passed, playerId] } }, now)
}

/** Turns the cards over as soon as nobody can react any more. */
function endReactions(state: QuartettState, now: number, force = false): QuartettState {
  const announced = state.specials?.announced
  if (state.phase !== 'reacting' || !announced || (!force && pendingReactors(state).length > 0)) return state
  return settleTrick(state, announced.stat, topCards(state), announced.autoPicked, now)
}

function topCards(state: QuartettState): Record<string, string> {
  return Object.fromEntries(alivePlayers(state).map((id) => [id, state.piles[id][0]]))
}

/** Announces a stat. The cards turn over at once, unless somebody can still answer with a Special Action. */
export function playTrick(
  state: QuartettState,
  playerId: string,
  stat: StatKey,
  { now = 0, autoPicked = false }: { now?: number; autoPicked?: boolean } = {},
): QuartettState {
  assertMayChoose(state, playerId, stat)
  if (state.handMode) throw new QuartettMoveError('In diesem Modus wird der Wert erst angesagt.')
  if (state.specials) {
    const reacting: QuartettState = {
      ...state, phase: 'reacting', turnEndsAt: now + showTimeLeft(state, now) + REACT_MS,
      specials: { ...state.specials, announced: { stat, autoPicked }, passed: [] },
    }
    return endReactions(reacting, now)
  }
  return settleTrick(state, stat, topCards(state), autoPicked, now)
}

/** Hand mode, step 1: the active player names the stat, then everyone lays a card. */
export function announceStat(
  state: QuartettState,
  playerId: string,
  stat: StatKey,
  { now = 0, autoPicked = false }: { now?: number; autoPicked?: boolean } = {},
): QuartettState {
  assertMayChoose(state, playerId, stat)
  if (!state.handMode) throw new QuartettMoveError('Handkarten gibt es nur im Modus „Handkarten“.')
  return { ...state, phase: 'laying', turnEndsAt: now + LAY_MS, handMode: { ...state.handMode, stat, autoPicked, laid: {} } }
}

/** Players who still have to lay a card in the running trick. */
export function missingLayers(state: QuartettState): string[] {
  const { handMode } = state
  return state.phase === 'laying' && handMode ? alivePlayers(state).filter((id) => !handMode.laid[id]) : []
}

/** Hand mode, step 2: a card goes face down. The last one turns them all over. */
export function layCard(state: QuartettState, playerId: string, cardId: string, { now = 0 }: { now?: number } = {}): QuartettState {
  const { handMode } = state
  if (state.phase !== 'laying' || !handMode) throw new QuartettMoveError('Gerade werden keine Karten gelegt.')
  if (!missingLayers(state).includes(playerId)) throw new QuartettMoveError('Du kannst gerade keine Karte legen.')
  if (!handCards(state, playerId).some((card) => card.id === cardId)) throw new QuartettMoveError('Diese Karte hast du nicht auf der Hand.')
  const next: QuartettState = { ...state, handMode: { ...handMode, laid: { ...handMode.laid, [playerId]: cardId } } }
  return missingLayers(next).length === 0
    ? settleTrick(next, handMode.stat!, next.handMode!.laid, handMode.autoPicked, now)
    : next
}

/** No further trick will follow the one that was just played. */
function isDecided(state: QuartettState): boolean {
  return alivePlayers(state).length <= 1 || state.round >= state.maxRounds || sprintWinner(state) !== null
}

/** Ends the reveal: either the next round starts or the game is over. */
export function advance(state: QuartettState, { now = 0 }: { now?: number } = {}): QuartettState {
  if (state.phase !== 'reveal') return state
  const alive = alivePlayers(state)
  if (isDecided(state)) {
    const done: QuartettState = { ...state, phase: 'finished', turnEndsAt: null, revealEndsAt: null }
    // A last tied pot belongs to the only player still holding cards.
    if (!state.handMode && alive.length === 1 && done.pot.length > 0) {
      done.piles = { ...done.piles, [alive[0]]: [...done.piles[alive[0]], ...done.pot] }
      done.pot = []
    }
    return { ...done, ranking: rankPlayers(done) }
  }
  return {
    ...state,
    phase: 'playing',
    round: state.round + 1,
    turnEndsAt: now + TURN_MS,
    revealEndsAt: null,
    handMode: state.handMode ? { ...state.handMode, stat: null, autoPicked: false, laid: {} } : state.handMode,
    specials: state.specials ? { ...state.specials, active: [], announced: null, passed: [] } : state.specials,
  }
}

/** The stat and card an automatic turn uses. With a flipped mattress the lowest value is the strongest. */
function autoChoice(state: QuartettState, cards: Card[], stats: readonly StatKey[]): { stat: StatKey; card: Card } {
  const sign = isFlipped(activeSpecials(state)) ? -1 : 1
  return stats.flatMap((stat) => cards.map((card) => ({ stat, card })))
    .reduce((best, option) => sign * statValue(option.card, option.stat) > sign * statValue(best.card, best.stat) ? option : best)
}

/**
 * Plays for whoever ran out of time or left: the strongest stat of the active player, or in hand mode
 * the strongest card for everyone who has not laid one yet. Never plays a Special Action.
 */
export function autoPlay(state: QuartettState, { now = 0 }: { now?: number } = {}): QuartettState {
  if (state.phase === 'reacting') return endReactions(state, now, true)
  if (state.phase === 'laying' && state.handMode?.stat) {
    const { stat } = state.handMode
    return missingLayers(state).reduce((current, id) => layCard(current, id, autoChoice(state, handCards(state, id), [stat]).card.id, { now }), state)
  }
  if (state.phase !== 'playing') return state
  const cards = handCards(state, state.activeId)
  if (cards.length === 0) return state
  const { stat } = autoChoice(state, cards, STAT_KEYS)
  return state.handMode
    ? announceStat(state, state.activeId, stat, { now, autoPicked: true })
    : playTrick(state, state.activeId, stat, { now, autoPicked: true })
}

export function renamePlayer(state: QuartettState, playerId: string, name: string): QuartettState {
  if (!state.players[playerId] || state.players[playerId].name === name) return state
  return { ...state, players: { ...state.players, [playerId]: { ...state.players[playerId], name } } }
}
