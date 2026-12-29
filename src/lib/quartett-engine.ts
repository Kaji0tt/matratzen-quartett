import type { Card, CardStats } from '../types/index.ts'
import {
  AUGMENT_MS, blanketReach, BUGS_POINTS, FRESH_POINTS, luckChance, MEMORY_BONUS, offerAugments, rulesFor, seededRandom, spreadPoints, stacksOf, valueBonus,
  type AugmentId, type PickedAugment,
} from './augments.ts'
import { DEFAULT_RULES, winsNeeded } from './game-config.ts'
import {
  ALL_IN_TRICKS, boostedValue, isAllIn, isFlipped, junkBonus, REACT_MS, SPECIAL_IDS, SPECIAL_GOALS, SPECIAL_SHOW_MS, UNLOCK_SHOW_MS,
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
  /** What the trick added to the winner's score: 0 when every loser was shielded. */
  points?: number
  /** Special Actions played in this trick. */
  specials?: PlayedSpecial[]
  unlocked?: UnlockedSpecial[]
  /** The reveal waits this long, until the last Special Action has been shown. */
  introMs?: number
  /** Length of the whole reveal, intro included. */
  revealMs?: number
  /** Augments that changed this trick or its cards. */
  augments?: { playerId: string; augment: AugmentId }[]
  /** Score before the trick, so the screen can hold the new one back until the cards are decided. */
  before?: {
    counts: Record<string, number>; tricks: Record<string, number>; pot: number; progress: SpecialProgress | null
    /** Points from augments the played cards had during the trick, by card id. */
    bonuses?: Record<string, Card['game_bonuses']>
  }
}

/** Several games in a row; between them everyone picks an augment. */
export interface MatchState {
  /** The running game, from 1. */
  number: number
  /** Length of the match in games. Missing in matches started before it could be set: seven. */
  bestOf?: number
  /** Games won. */
  wins: Record<string, number>
  /** Tricks won in all finished games. */
  tricks: Record<string, number>
  augments: Record<string, PickedAugment[]>
  /** Between two games: what everyone who has not chosen yet can choose from. */
  offers: Record<string, AugmentId[]>
  /** Winner of the last finished game; null after a draw. */
  lastWinner: string | null
  /** Who had left for good when the match ended early. */
  gone: string[]
  /** Everyone's own cards, dealt anew for every game. */
  decks: Record<string, string[]>
  /** Source of all randomness during the match. Never public. */
  seed: string
}

export interface QuartettState {
  /** reacting: the stat is announced and others may answer with a Special Action. augment: a game of the match is over, everyone picks an augment. */
  phase: 'playing' | 'reacting' | 'reveal' | 'augment' | 'finished'
  seats: string[]
  players: Record<string, QuartettPlayer>
  cards: Record<string, Card>
  /** Top of the pile is index 0. */
  piles: Record<string, string[]>
  pot: string[]
  activeId: string
  /** Goes on counting through all games of a match. */
  round: number
  /** Only limits games without `targetTricks`, i.e. those started before targets existed. */
  maxRounds: number
  /** Whoever wins this many tricks first wins the game. */
  targetTricks?: number
  /** With a target: after this many rounds the game ends and most tricks win. */
  roundLimit?: number
  /** `round` in which the running game began. Missing means 1. */
  firstRound?: number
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
  /** Missing in games without Special Actions. */
  specials?: SpecialsState | null
  /** Missing in single games. */
  match?: MatchState | null
  /** Seitenschläfer: who put a card back in which round. */
  skipped?: { round: number; playerIds?: string[] } | null
}

/** Current streaks of one player. */
export interface SpecialStreaks {
  /** Stat this player announced last, and how often in a row. Missing in games started before this rule. */
  stat?: StatKey | null
  shield?: number
  /** Tricks lost by at least WIDE_GAP, or less with Leichtgewicht. Missing in games started before this rule. */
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
  /** Reaction window: what the others have chosen. Secret until everyone has decided; then it moves to `active`. */
  chosen?: PlayedSpecial[]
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
  return Math.max(0, card.stats[stat] + (card.stat_modifiers?.[stat] ?? 0) + gameBonus(card, stat))
}

/** Points the card gained or lost through augments in this game. */
export function gameBonus(card: Card, stat: StatKey): number {
  return Object.values(card.game_bonuses ?? {}).reduce((sum, bonus) => sum + bonus[stat], 0)
}

/** Rounds of the running game, the current one included. */
export function gameRound({ round, firstRound = 1 }: Pick<QuartettState, 'round' | 'firstRound'>): number {
  return round - firstRound + 1
}

function augmentsOf(state: QuartettState, playerId: string): PickedAugment[] | undefined {
  return state.match?.augments[playerId]
}

/** A value of the player's top card with everything their augments add. */
export function ownValue(state: QuartettState, playerId: string, stat: StatKey): number {
  const pile = state.piles[playerId]
  return statValue(state.cards[pile[0]], stat) + valueBonus(augmentsOf(state, playerId), stat, pile.length)
}

function newSpecials(seats: string[]): SpecialsState {
  return {
    ready: Object.fromEntries(seats.map((id) => [id, []])),
    streaks: Object.fromEntries(seats.map((id) => [id, { stat: null, shield: 0, flip: 0, junk: 0, allin: 0, shot: 0 }])),
    junkPlayed: {}, active: [], announced: null, passed: [], chosen: [],
  }
}

export function createGame(
  players: QuartettPlayer[],
  deck: Card[],
  { maxRounds = 30, targetTricks, roundLimit, bestOf = DEFAULT_RULES.bestOf, specials = false, match = false, now = 0, random = Math.random, startingPlayerId, hands }: {
    maxRounds?: number
    targetTricks?: number
    roundLimit?: number
    bestOf?: number
    specials?: boolean
    /** Best of `bestOf` instead of a single game. */
    match?: boolean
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
    maxRounds,
    ...(targetTricks ? { targetTricks } : {}),
    ...(roundLimit ? { roundLimit } : {}),
    tricks: Object.fromEntries(seats.map((id) => [id, 0])),
    lastTrick: null,
    turnEndsAt: now + TURN_MS,
    revealEndsAt: null,
    ranking: [],
    specials: specials ? newSpecials(seats) : null,
    ...(match ? {
      match: {
        number: 1,
        bestOf,
        wins: Object.fromEntries(seats.map((id) => [id, 0])),
        tricks: Object.fromEntries(seats.map((id) => [id, 0])),
        augments: Object.fromEntries(seats.map((id) => [id, []])),
        offers: {}, lastWinner: null, gone: [], decks: piles,
        seed: Array.from({ length: 4 }, () => Math.floor(random() * 4294967296).toString(36)).join('-'),
      },
    } : {}),
  }
}

export function alivePlayers(state: QuartettState): string[] {
  return state.seats.filter((id) => state.piles[id].length > 0)
}

export function topCard(state: QuartettState, playerId: string): Card | null {
  const cardId = state.piles[playerId]?.[0]
  return cardId ? state.cards[cardId] : null
}

/** Somebody has won as many tricks as the game was set to. */
export function targetReached({ targetTricks, tricks }: Pick<QuartettState, 'targetTricks' | 'tricks'>): boolean {
  return !!targetTricks && Object.values(tricks).some((count) => count >= targetTricks)
}

/**
 * What decides the ranking, most important first. With a target: tricks, then cards; if nobody got there
 * because the others ran out of cards, the last player holding cards comes first. Without one: cards, then tricks.
 */
function rankKey(state: QuartettState, id: string): number[] {
  if (state.targetTricks) {
    const survived = !targetReached(state) && state.piles[id].length > 0 && alivePlayers(state).length === 1
    return [survived ? 1 : 0, state.tricks[id], state.piles[id].length]
  }
  return [state.piles[id].length, state.tricks[id]]
}

function compareKeys(a: number[], b: number[]): number {
  for (let index = 0; index < a.length; index += 1) if (a[index] !== b[index]) return b[index] - a[index]
  return 0
}

/** A finished match: whoever stayed, then games won, then all tricks. */
function matchKey(match: MatchState, id: string): number[] {
  return [match.gone.includes(id) ? 0 : 1, match.wins[id], match.tricks[id]]
}

function rankBy(state: QuartettState, key: (id: string) => number[]): string[] {
  return [...state.seats].sort((a, b) => compareKeys(key(a), key(b)) || state.seats.indexOf(a) - state.seats.indexOf(b))
}

/** Ranking of the game on the table. */
export function rankPlayers(state: QuartettState): string[] {
  return rankBy(state, (id) => rankKey(state, id))
}

/** Players who share first place (more than one only after a draw). */
export function winners(state: QuartettState): string[] {
  if (state.phase !== 'finished' || state.ranking.length === 0) return []
  const { match } = state
  const key = (id: string) => match ? matchKey(match, id) : rankKey(state, id)
  const first = key(state.ranking[0])
  return state.ranking.filter((id) => compareKeys(key(id), first) === 0)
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

function trickPlay(state: QuartettState, playerId: string, stat: StatKey): TrickPlay {
  const played = activeSpecials(state).find((entry) => entry.playerId === playerId)
  return { playerId, cardId: state.piles[playerId][0], value: boostedValue(ownValue(state, playerId, stat), stat, played) }
}

/** Null when the deciding value is shared. `reach`: up to this far behind the best value a player still wins (Decke klauen). */
export function trickWinner(plays: TrickPlay[], lowestWins: boolean, reach: (id: string) => number = () => 0): string | null {
  const values = plays.map((play) => play.value)
  const deciding = lowestWins ? Math.min(...values) : Math.max(...values)
  const behind = (play: TrickPlay) => Math.abs(play.value - deciding)
  // Of several thieves the best value wins; a leader who is one keeps the trick.
  const thieves = plays.filter((play) => reach(play.playerId) > 0 && behind(play) <= reach(play.playerId))
  const closest = Math.min(...thieves.map(behind))
  const leaders = thieves.length > 0 ? thieves.filter((play) => behind(play) === closest) : plays.filter((play) => behind(play) === 0)
  return leaders.length === 1 ? leaders[0].playerId : null
}

/** Everything random in a match comes from its seed, so replaying a late request gives the same result. */
function matchRandom(state: QuartettState, label: string): () => number {
  return seededRandom(`${state.match!.seed}:${state.match!.number}:${state.round}:${label}`)
}

function withBonus(card: Card, source: keyof NonNullable<Card['game_bonuses']>, change: (values: CardStats) => CardStats): Card {
  const values = Object.fromEntries(STAT_KEYS.map((key) => [key, statValue(card, key)])) as unknown as CardStats
  const changed = change(values)
  const bonus = Object.fromEntries(STAT_KEYS.map((key) => [key, (card.game_bonuses?.[source]?.[key] ?? 0) + changed[key] - values[key]])) as unknown as CardStats
  return { ...card, game_bonuses: { ...card.game_bonuses, [source]: bonus } }
}

/** Milliseconds until every played Special Action has been shown. */
function showTimeLeft(state: QuartettState, now: number): number {
  return Math.max(0, ...activeSpecials(state).map((entry) => entry.showAt + SPECIAL_SHOW_MS - now))
}

function isShielded(played: readonly PlayedSpecial[], playerId: string): boolean {
  return played.some((entry) => entry.playerId === playerId && entry.special === 'shield')
}

/** Ends a trick: compares the top cards, moves them and counts the streaks. */
function settleTrick(state: QuartettState, stat: StatKey, autoPicked: boolean, now: number): QuartettState {
  const active = activeSpecials(state)
  const contenders = alivePlayers(state)
  const plays = contenders.map((id) => trickPlay(state, id, stat))
  const flipped = isFlipped(active)
  const winnerId = trickWinner(plays, flipped, (id) => blanketReach(augmentsOf(state, id)))
  const cards = { ...state.cards }
  const effects: NonNullable<TrickResult['augments']> = []
  if (winnerId && winnerId !== trickWinner(plays, flipped)) effects.push({ playerId: winnerId, augment: 'blanket' })
  const allIn = isAllIn(active)

  const piles: Record<string, string[]> = Object.fromEntries(state.seats.map((id) => [id, [...state.piles[id]]]))
  /** What each player loses if they do not win the trick, or puts into the pot. */
  const stakes: Record<string, string[]> = {}
  for (const id of contenders) {
    // All In: the card that would come next is at stake too. Whoever has none only risks the played one.
    const extra = allIn ? piles[id].splice(1, 1) : []
    const played = piles[id].shift()!
    const protectedCard = id !== winnerId && isShielded(active, id)
    if (protectedCard) {
      piles[id].push(played)
      const memory = stacksOf(augmentsOf(state, id), 'memory')
      if (memory > 0 && winnerId) {
        cards[played] = withBonus(cards[played], 'memory', (values) => ({ ...values, [stat]: values[stat] + memory * MEMORY_BONUS }))
        effects.push({ playerId: id, augment: 'memory' })
      }
    }
    stakes[id] = protectedCard ? extra : [played, ...extra]
  }

  let pot = [...state.pot]
  let wonCards = 0
  let gained = 0
  let points = 0
  const tricks = { ...state.tricks }
  if (winnerId) {
    // Winner's own card first, so the order in their pile stays readable.
    const loot = [...stakes[winnerId], ...contenders.filter((id) => id !== winnerId).flatMap((id) => stakes[id]), ...pot]
    wonCards = loot.length
    gained = loot.length - stakes[winnerId].length
    if (state.match) {
      for (const id of contenders) {
        const bugs = stacksOf(augmentsOf(state, id), 'bugs')
        if (id === winnerId || bugs === 0 || stakes[id].length === 0) continue
        for (const cardId of stakes[id]) cards[cardId] = withBonus(cards[cardId], 'bugs', (values) => spreadPoints(values, -bugs * BUGS_POINTS, matchRandom(state, `bugs:${cardId}`)))
        effects.push({ playerId: id, augment: 'bugs' })
      }
      const fresh = stacksOf(augmentsOf(state, winnerId), 'fresh')
      const taken = loot.filter((cardId) => !stakes[winnerId].includes(cardId))
      if (fresh > 0 && taken.length > 0) {
        for (const cardId of taken) cards[cardId] = withBonus(cards[cardId], 'fresh', (values) => spreadPoints(values, fresh * FRESH_POINTS, matchRandom(state, `fresh:${cardId}`)))
        effects.push({ playerId: winnerId, augment: 'fresh' })
      }
    }
    piles[winnerId].push(...loot)
    // A shield also denies the trick, unless someone without one was beaten as well.
    const beaten = contenders.some((id) => id !== winnerId && !isShielded(active, id))
    points = !beaten ? 0 : allIn ? ALL_IN_TRICKS : 1
    tricks[winnerId] += points
    pot = []
  } else {
    pot.push(...contenders.flatMap((id) => stakes[id]))
  }

  // Whoever chose the value behind a shield stays on turn, even if the trick is lost.
  const preferredNext = winnerId && !isShielded(active, state.activeId) ? winnerId : state.activeId
  const settled: QuartettState = {
    ...state,
    phase: 'reveal',
    cards,
    piles,
    pot,
    tricks,
    activeId: piles[preferredNext].length > 0 ? preferredNext : nextAlive(state, preferredNext, piles),
    turnEndsAt: null,
  }
  const { specials, unlocked } = countStreaks(settled, state.activeId, stat, plays, winnerId)
  const introMs = showTimeLeft(state, now)
  const revealMs = introMs + REVEAL_MS + (unlocked.length > 0 ? UNLOCK_SHOW_MS : 0)
  return {
    ...settled,
    specials,
    lastTrick: {
      round: state.round, stat, chooserId: state.activeId, plays, winnerId, wonCards, autoPicked,
      gained, points, specials: active, unlocked, introMs, revealMs, ...(effects.length > 0 ? { augments: effects } : {}),
      before: {
        counts: Object.fromEntries(state.seats.map((id) => [id, state.piles[id].length])),
        tricks: state.tricks, pot: state.pot.length,
        progress: state.specials ? allSpecialProgress(state) : null,
        ...(state.match ? { bonuses: Object.fromEntries(plays.map(({ cardId }) => [cardId, state.cards[cardId].game_bonuses])) } : {}),
      },
    },
    revealEndsAt: now + revealMs,
  }
}

/** Updates everyone's streaks after a trick and unlocks what they earned. */
function countStreaks(
  state: QuartettState, chooserId: string, stat: StatKey, plays: TrickPlay[], winnerId: string | null,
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
  const count = (playerId: string, special: Exclude<SpecialId, 'flip'>, met: boolean) => {
    const streak = streaks[playerId]
    const rules = rulesFor(augmentsOf(state, playerId))
    if (special === 'junk' && junkPlayed(specials, playerId) >= rules.junk.length) return
    streak[special] = met && !ready[playerId].includes(special) ? (streak[special] ?? 0) + 1 : 0
    if (streak[special] < (special === 'shot' ? rules.shotGoal : SPECIAL_GOALS[special])) return
    streak[special] = 0
    unlock(playerId, special)
  }

  const chooser = streaks[chooserId]
  // Tricks announced by others in between do not matter, only the own announcements count.
  if (chooser.stat !== stat) chooser.shield = 0
  chooser.stat = stat
  count(chooserId, 'shield', true)
  const winningValue = plays.find((play) => play.playerId === winnerId)?.value
  for (const { playerId, value } of plays) {
    const lost = winnerId !== null && winnerId !== playerId
    count(playerId, 'allin', winnerId === playerId)
    count(playerId, 'junk', lost)
    count(playerId, 'shot', lost)
    // The values as compared, Special Actions included. Closer tricks in between do not reset it.
    if (winningValue === undefined || Math.abs(winningValue - value) < rulesFor(augmentsOf(state, playerId)).wideGap || ready[playerId].includes('flip')) continue
    const streak = streaks[playerId]
    streak.flip = (streak.flip ?? 0) + 1
    if (streak.flip < SPECIAL_GOALS.flip) continue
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
  const { shield = 0, flip = 0, junk = 0, allin = 0, shot = 0 } = streaks[playerId] ?? {}
  return { shield, flip, junk, allin, shot }
}

export function allSpecialProgress(state: QuartettState): SpecialProgress {
  return Object.fromEntries(state.seats.map((id) => [id, specialProgress(state, id)]))
}

/** Reaction window: what this player has chosen. Nobody else may know yet. */
export function reactionOf(state: QuartettState, playerId: string): PlayedSpecial | null {
  return state.specials?.chosen?.find((entry) => entry.playerId === playerId) ?? null
}

/** Reaction window: players who hold a Special Action and have neither played one nor passed. */
export function pendingReactors(state: QuartettState): string[] {
  const { specials } = state
  if (state.phase !== 'reacting' || !specials) return []
  return alivePlayers(state).filter((id) => id !== state.activeId && specials.ready[id].length > 0
    && !specials.passed.includes(id) && !reactionOf(state, id))
}

/** Whoever is on turn plays before announcing, the others after it. */
export function mayPlaySpecial(state: QuartettState, playerId: string): boolean {
  if (!state.specials || state.specials.active.some((entry) => entry.playerId === playerId)) return false
  if (state.phase === 'playing') return playerId === state.activeId
  return pendingReactors(state).includes(playerId)
}

/** On turn the action counts and shows at once; a reaction stays secret until the window closes. */
export function playSpecial(
  state: QuartettState, playerId: string, special: SpecialId, { stat, now = 0 }: { stat?: StatKey; now?: number } = {},
): QuartettState {
  const { specials } = state
  if (!specials || !mayPlaySpecial(state, playerId)) throw new QuartettMoveError('Gerade kannst du keine Special Action einsetzen.')
  if (!SPECIAL_IDS.includes(special) || !specials.ready[playerId].includes(special)) throw new QuartettMoveError('Diese Special Action hast du noch nicht freigeschaltet.')

  const entry: PlayedSpecial = { playerId, special, showAt: now + showTimeLeft(state, now) }
  if (special === 'junk') {
    // Once a stat is announced, only that one can still be raised.
    const target = specials.announced?.stat ?? stat
    if (!target || !STAT_KEYS.includes(target)) throw new QuartettMoveError('Wähle den Wert, den der Sperrmüll erhöhen soll.')
    entry.stat = target
    entry.amount = junkBonus(junkPlayed(specials, playerId), rulesFor(augmentsOf(state, playerId)).junk)
  }
  if (state.phase === 'reacting') return endReactions({ ...state, specials: { ...specials, chosen: [...(specials.chosen ?? []), entry] } }, now)
  return spendSpecial(state, entry)
}

/** Takes the action from its player's supply and puts it into the trick. */
function spendSpecial(state: QuartettState, entry: PlayedSpecial): QuartettState {
  const specials = state.specials!
  const { playerId, special } = entry
  const ready = { ...specials.ready, [playerId]: specials.ready[playerId].filter((id) => id !== special) }
  const played = special === 'junk' ? { ...specials.junkPlayed, [playerId]: junkPlayed(specials, playerId) + 1 } : specials.junkPlayed
  return { ...state, specials: { ...specials, ready, junkPlayed: played, active: [...specials.active, entry] } }
}

/** Reaction window: this player lets the trick go on without a Special Action. */
export function passReaction(state: QuartettState, playerId: string, { now = 0 }: { now?: number } = {}): QuartettState {
  if (!pendingReactors(state).includes(playerId)) throw new QuartettMoveError('Gerade gibt es nichts zu passen.')
  return endReactions({ ...state, specials: { ...state.specials!, passed: [...state.specials!.passed, playerId] } }, now)
}

/** Once nobody can react any more, all reactions show one after the other and the cards turn over. */
function endReactions(state: QuartettState, now: number, force = false): QuartettState {
  const announced = state.specials?.announced
  if (state.phase !== 'reacting' || !announced || (!force && pendingReactors(state).length > 0)) return state
  const revealed = (state.specials!.chosen ?? []).reduce<QuartettState>(
    (current, entry) => spendSpecial(current, { ...entry, showAt: now + showTimeLeft(current, now) }),
    { ...state, specials: { ...state.specials!, chosen: [] } },
  )
  return settleTrick(revealed, announced.stat, announced.autoPicked, now)
}

/** Announces a stat. The cards turn over at once, unless somebody can still answer with a Special Action. */
export function playTrick(
  state: QuartettState,
  playerId: string,
  stat: StatKey,
  { now = 0, autoPicked = false }: { now?: number; autoPicked?: boolean } = {},
): QuartettState {
  assertMayChoose(state, playerId, stat)
  if (state.specials) {
    const reacting: QuartettState = {
      ...state, phase: 'reacting', turnEndsAt: now + showTimeLeft(state, now) + REACT_MS,
      specials: { ...state.specials, announced: { stat, autoPicked }, passed: [], chosen: [] },
    }
    return endReactions(reacting, now)
  }
  return settleTrick(state, stat, autoPicked, now)
}

/** No further trick will follow the one that was just played. */
function isDecided(state: QuartettState): boolean {
  if (alivePlayers(state).length <= 1) return true
  if (!state.targetTricks) return state.round >= state.maxRounds
  return targetReached(state) || (!!state.roundLimit && gameRound(state) >= state.roundLimit)
}

/** Ends the reveal: either the next round starts or the game is over. `gone`: players who have left for good. */
export function advance(state: QuartettState, { now = 0, gone = [] }: { now?: number; gone?: readonly string[] } = {}): QuartettState {
  if (state.phase !== 'reveal') return state
  const alive = alivePlayers(state)
  if (isDecided(state)) {
    const done: QuartettState = { ...state, phase: 'finished', turnEndsAt: null, revealEndsAt: null }
    // A last tied pot belongs to the only player still holding cards.
    if (alive.length === 1 && done.pot.length > 0) {
      done.piles = { ...done.piles, [alive[0]]: [...done.piles[alive[0]], ...done.pot] }
      done.pot = []
    }
    return done.match ? endMatchGame(done, now, gone) : { ...done, ranking: rankPlayers(done) }
  }
  return {
    ...state,
    phase: 'playing',
    round: state.round + 1,
    turnEndsAt: now + TURN_MS,
    revealEndsAt: null,
    specials: state.specials ? { ...state.specials, active: [], announced: null, passed: [] } : state.specials,
  }
}

/** Counts a finished game of a match. Then everyone picks an augment, or the match is decided. */
function endMatchGame(state: QuartettState, now: number, gone: readonly string[]): QuartettState {
  const { match, seats } = state
  if (!match) return state
  const ranking = rankPlayers(state)
  const draw = compareKeys(rankKey(state, ranking[0]), rankKey(state, ranking[1])) === 0
  const lastWinner = draw ? null : ranking[0]
  const next: QuartettState = {
    ...state,
    match: {
      ...match, lastWinner,
      wins: Object.fromEntries(seats.map((id) => [id, match.wins[id] + (id === lastWinner ? 1 : 0)])),
      tricks: Object.fromEntries(seats.map((id) => [id, match.tricks[id] + state.tricks[id]])),
    },
  }
  const { bestOf = 7 } = match
  if (Object.values(next.match!.wins).some((wins) => wins >= winsNeeded(bestOf)) || match.number >= bestOf) return finishMatch(next, [])
  if (seats.filter((id) => !gone.includes(id)).length <= 1) return finishMatch(next, gone)
  return {
    ...next, phase: 'augment', ranking, turnEndsAt: now + AUGMENT_MS,
    match: { ...next.match!, offers: Object.fromEntries(seats.map((id) => [id, offerAugments(match.augments[id], matchRandom(state, `offer:${id}`))])) },
  }
}

/** `gone`: whoever has left comes last, so the only one still there wins. */
export function finishMatch(state: QuartettState, gone: readonly string[]): QuartettState {
  const match: MatchState = { ...state.match!, offers: {}, gone: [...gone] }
  return { ...state, phase: 'finished', match, turnEndsAt: null, revealEndsAt: null, ranking: rankBy(state, (id) => matchKey(match, id)) }
}

/** Picks one of the offered augments; the next game starts once everybody has one. */
export function chooseAugment(
  state: QuartettState, playerId: string, augment: AugmentId, { stat, now = 0 }: { stat?: StatKey; now?: number } = {},
): QuartettState {
  const { match } = state
  const offer = match?.offers[playerId]
  if (state.phase !== 'augment' || !match || !offer) throw new QuartettMoveError('Gerade kannst du kein Augment wählen.')
  if (!offer.includes(augment)) throw new QuartettMoveError('Dieses Augment steht nicht zur Auswahl.')
  if (augment === 'favorite' && (!stat || !STAT_KEYS.includes(stat))) throw new QuartettMoveError('Wähle den Wert für deinen Stammplatz.')
  const { [playerId]: _, ...offers } = match.offers
  const picked: PickedAugment = augment === 'favorite' ? { id: augment, stat } : { id: augment }
  const next = { ...state, match: { ...match, offers, augments: { ...match.augments, [playerId]: [...match.augments[playerId], picked] } } }
  return Object.keys(offers).length === 0 ? startNextGame(next, now) : next
}

/** Time is up: whoever has not chosen gets a random one of their three. */
export function autoAugments(state: QuartettState, { now = 0 }: { now?: number } = {}): QuartettState {
  return Object.entries(state.match?.offers ?? {}).reduce((current, [id, offer]) => {
    const random = matchRandom(state, `auto:${id}`)
    return chooseAugment(current, id, offer[Math.floor(random() * offer.length)], { stat: STAT_KEYS[Math.floor(random() * STAT_KEYS.length)], now })
  }, state)
}

/** Deals everyone their own cards again, without the points they gained or lost. Augments stay. */
function startNextGame(state: QuartettState, now: number): QuartettState {
  const match = { ...state.match!, number: state.match!.number + 1 }
  return {
    ...state,
    phase: 'playing',
    match,
    cards: Object.fromEntries(Object.entries(state.cards).map(([id, { game_bonuses: _, ...card }]) => [id, card])),
    piles: Object.fromEntries(state.seats.map((id) => [id, shuffle(match.decks[id], matchRandom(state, `deal:${id}`))])),
    pot: [],
    // Whoever did worst begins.
    activeId: state.ranking[state.ranking.length - 1],
    round: state.round + 1,
    firstRound: state.round + 1,
    tricks: Object.fromEntries(state.seats.map((id) => [id, 0])),
    lastTrick: null,
    turnEndsAt: now + TURN_MS,
    revealEndsAt: null,
    ranking: [],
    specials: state.specials ? newSpecials(state.seats) : state.specials,
    skipped: null,
  }
}

/** Röntgenblick: the others' top cards, if the player is lucky in this round. It does not matter who is on turn. */
export function seenCards(state: QuartettState, playerId: string): Record<string, Card> | null {
  if (!state.match || !topCard(state, playerId) || (state.phase !== 'playing' && state.phase !== 'reacting')) return null
  if (matchRandom(state, `xray:${playerId}`)() >= luckChance(augmentsOf(state, playerId), 'xray')) return null
  return Object.fromEntries(alivePlayers(state).filter((id) => id !== playerId).map((id) => [id, topCard(state, id)!]))
}

/** Seitenschläfer: who has put a card back in this round. */
export function skippers({ skipped, round }: Pick<QuartettState, 'skipped' | 'round'>): string[] {
  return skipped?.round === round ? skipped.playerIds ?? [] : []
}

/** Seitenschläfer: until a value is announced, everyone who is lucky in this round may put their card back once. */
export function maySkip(state: QuartettState, playerId: string): boolean {
  return !!state.match && state.phase === 'playing' && state.piles[playerId]?.length > 1
    && !skippers(state).includes(playerId)
    && matchRandom(state, `skip:${playerId}`)() < luckChance(augmentsOf(state, playerId), 'sidesleeper')
}

/** Puts the top card under the pile. The round goes on with the next one. */
export function skipCard(state: QuartettState, playerId: string): QuartettState {
  if (!maySkip(state, playerId)) throw new QuartettMoveError('Gerade kannst du keine Karte überspringen.')
  const [top, ...rest] = state.piles[playerId]
  return { ...state, piles: { ...state.piles, [playerId]: [...rest, top] }, skipped: { round: state.round, playerIds: [...skippers(state), playerId] } }
}

/** Plays the strongest stat for whoever ran out of time or left. Never plays a Special Action. */
export function autoPlay(state: QuartettState, { now = 0 }: { now?: number } = {}): QuartettState {
  if (state.phase === 'reacting') return endReactions(state, now, true)
  if (state.phase !== 'playing' || !topCard(state, state.activeId)) return state
  // With a flipped mattress the lowest value is the strongest.
  const sign = isFlipped(activeSpecials(state)) ? -1 : 1
  const stat = STAT_KEYS.reduce((best, key) => sign * ownValue(state, state.activeId, key) > sign * ownValue(state, state.activeId, best) ? key : best)
  return playTrick(state, state.activeId, stat, { now, autoPicked: true })
}

export function renamePlayer(state: QuartettState, playerId: string, name: string): QuartettState {
  if (!state.players[playerId] || state.players[playerId].name === name) return state
  return { ...state, players: { ...state.players, [playerId]: { ...state.players[playerId], name } } }
}
