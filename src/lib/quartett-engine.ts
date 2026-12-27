import type { Card, CardStats } from '../types/index.ts'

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
}

export interface QuartettState {
  /** laying: hand mode only, the stat is announced and everyone lays a card face down. */
  phase: 'playing' | 'laying' | 'reveal' | 'finished'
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
  { maxRounds = 30, targetTricks = null, handMode = false, now = 0, random = Math.random, startingPlayerId, hands }: {
    maxRounds?: number
    targetTricks?: number | null
    handMode?: boolean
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

function trickPlay(state: QuartettState, playerId: string, cardId: string, stat: StatKey): TrickPlay {
  return { playerId, cardId, value: statValue(state.cards[cardId], stat) }
}

/** null when the highest value is shared. */
function trickWinner(plays: TrickPlay[]): string | null {
  const highest = Math.max(...plays.map((play) => play.value))
  const leaders = plays.filter((play) => play.value === highest)
  return leaders.length === 1 ? leaders[0].playerId : null
}

export function playTrick(
  state: QuartettState,
  playerId: string,
  stat: StatKey,
  { now = 0, autoPicked = false }: { now?: number; autoPicked?: boolean } = {},
): QuartettState {
  assertMayChoose(state, playerId, stat)
  if (state.handMode) throw new QuartettMoveError('In diesem Modus wird der Wert erst angesagt.')

  const contenders = alivePlayers(state)
  const plays = contenders.map((id) => trickPlay(state, id, state.piles[id][0], stat))
  const winnerId = trickWinner(plays)

  const piles: Record<string, string[]> = Object.fromEntries(
    state.seats.map((id) => [id, contenders.includes(id) ? state.piles[id].slice(1) : [...state.piles[id]]]),
  )
  const played = plays.map((play) => play.cardId)
  let pot = [...state.pot]
  let wonCards = 0
  const tricks = { ...state.tricks }
  if (winnerId) {
    // Winner's own card first, so the order in their pile stays readable.
    const won = [...played.filter((id) => id === state.piles[winnerId][0]), ...played.filter((id) => id !== state.piles[winnerId][0]), ...pot]
    piles[winnerId].push(...won)
    wonCards = won.length
    tricks[winnerId] += 1
    pot = []
  } else {
    pot = [...pot, ...played]
  }

  const preferredNext = winnerId ?? playerId
  const activeId = piles[preferredNext].length > 0 ? preferredNext : nextAlive(state, preferredNext, piles)

  return {
    ...state,
    phase: 'reveal',
    piles,
    pot,
    tricks,
    activeId,
    lastTrick: { round: state.round, stat, chooserId: playerId, plays, winnerId, wonCards, autoPicked },
    turnEndsAt: null,
    revealEndsAt: now + REVEAL_MS,
  }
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
  return missingLayers(next).length === 0 ? settleHandTrick(next, now) : next
}

function settleHandTrick(state: QuartettState, now: number): QuartettState {
  const handMode = state.handMode!
  const stat = handMode.stat!
  const contenders = alivePlayers(state)
  const plays = contenders.map((id) => trickPlay(state, id, handMode.laid[id], stat))
  const winnerId = trickWinner(plays)

  // The next pile card takes the free place, so the other hand cards keep their position.
  const piles = Object.fromEntries(state.seats.map((id) => {
    const laid = handMode.laid[id]
    if (!laid) return [id, state.piles[id]]
    const hand = state.piles[id].slice(0, HAND_SIZE)
    const [drawn, ...rest] = state.piles[id].slice(HAND_SIZE)
    return [id, [...hand.flatMap((cardId) => cardId !== laid ? [cardId] : drawn ? [drawn] : []), ...rest]]
  }))
  const played = plays.map((play) => play.cardId)
  const wonCards = winnerId ? played.length + state.pot.length : 0
  const next = {
    ...state,
    piles,
    pot: winnerId ? [] : [...state.pot, ...played],
    tricks: winnerId ? { ...state.tricks, [winnerId]: state.tricks[winnerId] + 1 } : state.tricks,
    handMode: { ...handMode, won: winnerId ? { ...handMode.won, [winnerId]: handMode.won[winnerId] + wonCards } : handMode.won },
  }
  const preferredNext = winnerId ?? state.activeId
  return {
    ...next,
    phase: 'reveal',
    activeId: piles[preferredNext].length > 0 ? preferredNext : nextAlive(state, preferredNext, piles),
    lastTrick: { round: state.round, stat, chooserId: state.activeId, plays, winnerId, wonCards, autoPicked: handMode.autoPicked },
    turnEndsAt: null,
    revealEndsAt: now + REVEAL_MS,
  }
}

/** Ends the reveal: either the next round starts or the game is over. */
export function advance(state: QuartettState, { now = 0 }: { now?: number } = {}): QuartettState {
  if (state.phase !== 'reveal') return state
  const alive = alivePlayers(state)
  const finished = alive.length <= 1 || state.round >= state.maxRounds || sprintWinner(state) !== null
  if (finished) {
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
  }
}

/**
 * Plays for whoever ran out of time or left: the strongest stat of the active player,
 * or in hand mode the strongest card for everyone who has not laid one yet.
 */
export function autoPlay(state: QuartettState, { now = 0 }: { now?: number } = {}): QuartettState {
  if (state.phase === 'laying' && state.handMode?.stat) {
    const { stat } = state.handMode
    return missingLayers(state).reduce((current, id) => layCard(current, id, bestCard(handCards(state, id), stat).id, { now }), state)
  }
  if (state.phase !== 'playing') return state
  if (state.handMode) {
    const hand = handCards(state, state.activeId)
    if (hand.length === 0) return state
    const stat = STAT_KEYS.reduce((best, key) =>
      statValue(bestCard(hand, key), key) > statValue(bestCard(hand, best), best) ? key : best, STAT_KEYS[0])
    return announceStat(state, state.activeId, stat, { now, autoPicked: true })
  }
  const card = topCard(state, state.activeId)
  if (!card) return state
  return playTrick(state, state.activeId, bestStat(card), { now, autoPicked: true })
}

export function renamePlayer(state: QuartettState, playerId: string, name: string): QuartettState {
  if (!state.players[playerId] || state.players[playerId].name === name) return state
  return { ...state, players: { ...state.players, [playerId]: { ...state.players[playerId], name } } }
}
