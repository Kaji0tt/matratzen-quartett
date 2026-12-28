/**
 * Server-side room rules for the `game` edge function. Pure: no database, network
 * or clock access, so it runs the same in Deno and in Node tests.
 */
import {
  advance, allSpecialProgress, autoAugments, autoPlay, chooseAugment, createGame, finishMatch, MAX_PLAYERS, maySkip, MIN_PLAYERS,
  passReaction, pendingReactors, playSpecial, playTrick, QuartettMoveError, renamePlayer, reactionOf, seenCards, shuffle, skipCard, STAT_KEYS, TURN_MS, winners, type MatchState, type QuartettState, type StatKey,
} from '../../../src/lib/quartett-engine.ts'
import { AUGMENT_IDS, AUGMENT_MS, type AugmentId } from '../../../src/lib/augments.ts'
import { REACT_MS, SPECIAL_IDS, type SpecialId } from '../../../src/lib/specials.ts'
import { rollCardCopy } from '../../../src/lib/card-condition.ts'
import { buildDeck, cardsPerPlayer, standardDeck } from '../../../src/lib/deck.ts'
import { cardsForMatch, DEFAULT_RULES, readRules, type MatchRules } from '../../../src/lib/game-config.ts'
import {
  AWAY_AUGMENT_MS, AWAY_TURN_MS, MAX_MEMBERS, type GameRequest, type GameResponse, type PublicGame, type PublicMatch, type PublicRoom,
} from '../../../src/lib/game-protocol.ts'
import type { Card } from '../../../src/types/index.ts'

export class GameError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export interface PlayerEntry {
  id: string
  name: string
  tokenHash: string
  joinedAt: number
  away: boolean
  left: boolean
  /** The signed-in account behind this seat, verified by the edge function. Never public. */
  userId?: string | null
}

export interface RoomRecord {
  code: string
  hostId: string
  players: PlayerEntry[]
  game: QuartettState | null
  notice: string | null
  /** Rules of the next match, set in the lobby. */
  rules: MatchRules
  version: number
}

export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TOKEN_RE = /^[0-9a-f]{64}$/
const MAX_NAME_LENGTH = 20

// ── Request validation ───────────────────────────────────────────────

function field(body: Record<string, unknown>, key: string): unknown {
  return body[key]
}

function requireString(body: Record<string, unknown>, key: string, pattern: RegExp, message: string): string {
  const value = field(body, key)
  if (typeof value !== 'string' || !pattern.test(value)) throw new GameError(400, message)
  return value
}

export function cleanName(value: unknown): string {
  if (typeof value !== 'string') throw new GameError(400, 'Bitte gib einen Namen ein.')
  const name = value.replace(/\p{Cc}/gu, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH)
  if (!name) throw new GameError(400, 'Bitte gib einen Namen ein.')
  return name
}

function requireRound(body: Record<string, unknown>, key = 'round'): number {
  const round = field(body, key)
  if (typeof round !== 'number' || !Number.isInteger(round) || round < 1) throw new GameError(400, 'Ungültige Runde.')
  return round
}

function requireStat(value: unknown): StatKey {
  if (typeof value !== 'string' || !STAT_KEYS.includes(value as StatKey)) throw new GameError(400, 'Diesen Wert gibt es nicht.')
  return value as StatKey
}

export function parseRequest(body: unknown): GameRequest {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new GameError(400, 'Ungültige Anfrage.')
  const input = body as Record<string, unknown>
  const action = field(input, 'action')
  if (action === 'peek') return { action, code: requireString(input, 'code', CODE_RE, 'Ungültiger Raum-Code.') }

  const playerId = requireString(input, 'playerId', UUID_RE, 'Ungültige Spieler-ID.')
  const token = requireString(input, 'token', TOKEN_RE, 'Ungültiger Spieler-Schlüssel.')
  if (action === 'create') return { action, playerId, token, name: cleanName(field(input, 'name')) }

  const code = requireString(input, 'code', CODE_RE, 'Ungültiger Raum-Code.')
  switch (action) {
    case 'join':
    case 'rename':
      return { action, code, playerId, token, name: cleanName(field(input, 'name')) }
    case 'sync':
    case 'leave':
    case 'away':
    case 'rematch':
      return { action, code, playerId, token }
    case 'start':
      return { action, code, playerId, token, specials: field(input, 'specials') === true, match: field(input, 'match') === true }
    case 'rules': {
      const rules = readRules(field(input, 'rules'))
      const { bestOf, targetTricks, roundLimit } = (field(input, 'rules') ?? {}) as Partial<MatchRules>
      if (rules.bestOf !== bestOf || rules.targetTricks !== targetTricks || rules.roundLimit !== roundLimit) throw new GameError(400, 'Diese Einstellung gibt es nicht.')
      return { action, code, playerId, token, rules }
    }
    case 'augment': {
      const augment = field(input, 'augment')
      const stat = field(input, 'stat')
      if (typeof augment !== 'string' || !AUGMENT_IDS.includes(augment as AugmentId)) throw new GameError(400, 'Dieses Augment gibt es nicht.')
      return { action, code, playerId, token, augment: augment as AugmentId, ...(stat === undefined ? {} : { stat: requireStat(stat) }), game: requireRound(input, 'game') }
    }
    case 'special': {
      const special = field(input, 'special')
      const stat = field(input, 'stat')
      if (typeof special !== 'string' || !SPECIAL_IDS.includes(special as SpecialId)) throw new GameError(400, 'Diese Special Action gibt es nicht.')
      return { action, code, playerId, token, special: special as SpecialId, ...(stat === undefined ? {} : { stat: requireStat(stat) }), round: requireRound(input) }
    }
    case 'pass':
    case 'skip':
      return { action, code, playerId, token, round: requireRound(input) }
    case 'reward':
    case 'guest-reward':
      return { action, code, playerId, token, gameId: requireString(input, 'gameId', UUID_RE, 'Ungültiges Spiel.') }
    case 'pick':
      return { action, code, playerId, token, stat: requireStat(field(input, 'stat')), round: requireRound(input) }
    default:
      throw new GameError(400, 'Unbekannte Aktion.')
  }
}

// ── Time ─────────────────────────────────────────────────────────────

/** The real end of the current turn: much shorter when everyone it waits for is away. */
export function turnDeadline(game: QuartettState, players: PlayerEntry[]): number | null {
  if (game.turnEndsAt === null) return null
  if (game.phase === 'augment') {
    const choosing = players.filter((player) => !player.left && game.match?.offers[player.id])
    if (choosing.some((player) => !player.away)) return game.turnEndsAt
    return game.turnEndsAt - AUGMENT_MS + (choosing.length > 0 ? AWAY_AUGMENT_MS : 0)
  }
  if (game.phase !== 'playing' && game.phase !== 'reacting') return game.turnEndsAt
  const awaited = game.phase === 'reacting' ? pendingReactors(game) : [game.activeId]
  const present = awaited.some((id) => players.some((player) => player.id === id && !player.away && !player.left))
  if (present) return game.turnEndsAt
  // Nobody is there to react: the trick simply goes on.
  if (game.phase === 'reacting') return game.turnEndsAt - REACT_MS
  return game.turnEndsAt - TURN_MS + AWAY_TURN_MS
}

/**
 * Applies every timer that has run out by `now`: ends reveals and auto-plays expired turns.
 * Each step uses the time the timer actually ran out, so a late request replays history correctly.
 */
export function catchUp(game: QuartettState, players: PlayerEntry[], now: number): QuartettState {
  let current = game
  const gone = game.seats.filter((id) => !players.some((player) => player.id === id && !player.left))
  for (let step = 0; step < 1_000; step += 1) {
    if (current.phase === 'reveal' && current.revealEndsAt !== null && now >= current.revealEndsAt) {
      current = advance(current, { now: current.revealEndsAt, gone })
      continue
    }
    if (current.phase === 'augment' && current.seats.length - gone.length <= 1) return finishMatch(current, gone)
    const deadline = turnDeadline(current, players)
    if ((current.phase === 'playing' || current.phase === 'reacting') && deadline !== null && now >= deadline) {
      current = autoPlay(current, { now: deadline })
      continue
    }
    if (current.phase === 'augment' && deadline !== null && now >= deadline) {
      current = autoAugments(current, { now: deadline })
      continue
    }
    break
  }
  return current
}

// ── Views ────────────────────────────────────────────────────────────

/** A card as it was compared: what it gained or lost through the trick itself only shows the next time. */
function playedCard(game: QuartettState, cardId: string): Card {
  const card = game.cards[cardId]
  const bonuses = game.lastTrick?.before?.bonuses
  return bonuses ? { ...card, game_bonuses: bonuses[cardId] } : card
}

export function publicGame(game: QuartettState, players: PlayerEntry[]): PublicGame {
  return {
    phase: game.phase,
    seats: game.seats,
    names: Object.fromEntries(game.seats.map((id) => [id, game.players[id]?.name ?? 'Jemand'])),
    counts: Object.fromEntries(game.seats.map((id) => [id, game.piles[id].length])),
    pot: game.pot.length,
    activeId: game.activeId,
    round: game.round,
    maxRounds: game.maxRounds,
    targetTricks: game.targetTricks,
    roundLimit: game.roundLimit,
    firstRound: game.firstRound,
    tricks: game.tricks,
    lastTrick: game.lastTrick && {
      ...game.lastTrick,
      plays: game.lastTrick.plays.map((play) => ({ playerId: play.playerId, card: playedCard(game, play.cardId), value: play.value })),
    },
    turnEndsAt: turnDeadline(game, players),
    revealEndsAt: game.revealEndsAt,
    ranking: game.ranking,
    winners: winners(game),
    id: game.id ?? null,
    specials: game.specials ? {
      ready: game.specials.ready,
      progress: allSpecialProgress(game),
      junkPlayed: game.specials.junkPlayed ?? {},
      active: game.specials.active,
      announced: game.specials.announced?.stat ?? null,
      reactors: pendingReactors(game),
    } : null,
    match: game.match ? publicMatch(game.match) : null,
    skippedBy: game.skipped?.round === game.round ? game.skipped.playerId : null,
    seenBy: seenCards(game, game.activeId) ? game.activeId : null,
  }
}

/** The seed would give away every coming card and chance. */
function publicMatch({ decks: _decks, seed: _seed, ...match }: MatchState): PublicMatch {
  return match
}

export function publicRoom(room: RoomRecord): PublicRoom {
  return {
    code: room.code,
    version: room.version,
    hostId: room.hostId,
    notice: room.notice,
    rules: room.rules,
    players: room.players.map(({ id, name, joinedAt, away, left }) => ({ id, name, joinedAt, away, left })),
    game: room.game ? publicGame(room.game, room.players) : null,
  }
}

/** What only the caller may see: their top card, what their augments reveal and their secret reaction. */
export function privateView(room: RoomRecord, playerId: string): Pick<GameResponse, 'hand' | 'seen' | 'canSkip' | 'reaction'> {
  const hand = handFor(room, playerId)
  if (hand === undefined) return {}
  const seen = seenCards(room.game!, playerId)
  const reaction = reactionOf(room.game!, playerId)
  return {
    hand, ...(seen ? { seen } : {}), ...(maySkip(room.game!, playerId) ? { canSkip: true } : {}), ...(reaction ? { reaction } : {}),
  }
}

/** The caller's top card while a value is chosen or answered; undefined when there is nothing to show. */
export function handFor(room: RoomRecord, playerId: string): Card | null | undefined {
  const game = room.game
  if (!game || (game.phase !== 'playing' && game.phase !== 'reacting') || !game.seats.includes(playerId)) return undefined
  const cardId = game.piles[playerId][0]
  return cardId ? game.cards[cardId] : null
}

// ── Rewards ─────────────────────────────────────────────────────

/** Rows for `game_rewards`: most cards for the winner, one for everyone else. Whoever left the game early gets nothing. */
export function gameRewards(room: RoomRecord): { game_id: string; player_id: string; token_hash: string; card_count: number }[] {
  const { game } = room
  if (!game?.id || game.phase !== 'finished') return []
  const top = winners(game)
  return game.seats.flatMap((id) => {
    const player = room.players.find((entry) => entry.id === id)
    return player && !player.left ? [{ game_id: game.id!, player_id: id, token_hash: player.tokenHash, card_count: cardsForMatch(top, id) }] : []
  })
}

// ── Decks ───────────────────────────────────────────────────────

/**
 * Everyone's cards for one game: the standard deck, extended by the own cards they chose. Standard cards
 * get a condition for this game. No motif repeats within one player's cards; two players may hold the
 * same one, so ids are unique per seat.
 */
export function dealHands(seats: string[], catalogue: Card[], ownCards: Record<string, Card[]>, random: () => number): Record<string, Card[]> {
  const standard = standardDeck(catalogue)
  const count = Math.min(cardsPerPlayer(seats.length), standard.length)
  return Object.fromEntries(seats.map((id, seat) => {
    const deck = buildDeck(ownCards[id] ?? [], standard, count)
    const cards = [...deck.own, ...deck.standard.map((card) => rollCardCopy(card, random))]
    return [id, shuffle(cards, random).map((card) => ({ ...card, id: `${seat}-${card.id}` }))]
  }))
}

// ── Actions ──────────────────────────────────────────────────────────

export function createRoom(code: string, player: { id: string; name: string; tokenHash: string; userId?: string | null }, now: number): RoomRecord {
  return {
    code,
    hostId: player.id,
    players: [{ ...player, joinedAt: now, away: false, left: false }],
    game: null,
    notice: null,
    rules: DEFAULT_RULES,
    version: 1,
  }
}

function activePlayers(players: PlayerEntry[]): PlayerEntry[] {
  return players.filter((player) => !player.left).sort((a, b) => a.joinedAt - b.joinedAt)
}

/** Hands the host role on when the host has left the room. */
function withHost(room: RoomRecord): RoomRecord {
  const remaining = activePlayers(room.players)
  if (remaining.some((player) => player.id === room.hostId) || remaining.length === 0) return room
  return { ...room, hostId: remaining[0].id }
}

function hostIsGone(room: RoomRecord): boolean {
  const host = room.players.find((player) => player.id === room.hostId)
  return !host || host.left || host.away
}

export interface ApplyContext {
  now: number
  /** sha256 of the caller's token, hex. */
  tokenHash?: string
  /** The verified account of the caller, for `join`. */
  userId?: string | null
  /** The approved catalogue, loaded by the caller for `start`. */
  deck?: Card[]
  /** Own cards chosen for the deck by player id, loaded for `start`. */
  playerDecks?: Record<string, Card[]>
  random?: () => number
  /** Fresh id for a game that starts now. */
  gameId?: string
}

export interface ApplyResult {
  room: RoomRecord
  changed: boolean
  /** Nobody is left: the room can be deleted. */
  deleted: boolean
}

function updatePlayer(players: PlayerEntry[], id: string, patch: Partial<PlayerEntry>): PlayerEntry[] {
  return players.map((player) => player.id === id ? { ...player, ...patch } : player)
}

export function applyAction(room: RoomRecord, request: GameRequest, context: ApplyContext): ApplyResult {
  const { now } = context
  if (request.action === 'create') throw new GameError(400, 'Räume werden ohne Code erstellt.')

  let players = room.players
  let game = room.game
  if (request.action === 'peek') {
    return { room: { ...room, game: game ? catchUp(game, players, now) : null }, changed: false, deleted: false }
  }

  // Who is asking?
  const member = players.find((player) => player.id === request.playerId)
  if (member && member.tokenHash !== context.tokenHash) throw new GameError(403, 'Dieser Platz gehört jemand anderem.')
  if (!member && request.action !== 'join') throw new GameError(403, 'Du bist nicht in diesem Raum.')

  let next: RoomRecord = room
  let dirty = false
  const set = (patch: Partial<RoomRecord>) => {
    next = { ...next, ...patch }
    dirty = true
  }

  // Any request (except going away) shows the player is back.
  if (member && member.away && request.action !== 'away' && request.action !== 'leave') {
    players = updatePlayer(players, member.id, { away: false })
    set({ players })
  }

  if (game) {
    const caughtUp = catchUp(game, players, now)
    if (caughtUp !== game) {
      game = caughtUp
      set({ game })
    }
  }

  const playerId = request.playerId
  switch (request.action) {
    case 'join': {
      if (member) {
        players = updatePlayer(players, playerId, { name: request.name, left: false, away: false, userId: context.userId ?? null })
      } else {
        if (activePlayers(players).length >= MAX_MEMBERS) throw new GameError(409, 'Dieser Raum ist voll.')
        players = [...players, { id: playerId, name: request.name, tokenHash: context.tokenHash ?? '', joinedAt: now, away: false, left: false, userId: context.userId ?? null }]
      }
      set({ players, game: game ? renamePlayer(game, playerId, request.name) : game })
      break
    }
    case 'rename': {
      players = updatePlayer(players, playerId, { name: request.name })
      set({ players, game: game ? renamePlayer(game, playerId, request.name) : game })
      break
    }
    case 'away': {
      if (!member!.away) {
        players = updatePlayer(players, playerId, { away: true })
        set({ players })
      }
      break
    }
    case 'leave': {
      const seated = !!game && game.phase !== 'finished' && game.seats.includes(playerId)
      players = seated
        ? updatePlayer(players, playerId, { left: true, away: true })
        : players.filter((player) => player.id !== playerId)
      // Nobody has to wait for whoever has left.
      set({ players, ...(game && seated ? { game: catchUp(game, players, now) } : {}) })
      next = withHost(next)
      break
    }
    case 'augment': {
      // Too late or a double tap: the choice has already been made.
      if (!game || game.phase !== 'augment' || game.match?.number !== request.game || !game.match.offers[playerId]) break
      try {
        game = chooseAugment(game, playerId, request.augment, { stat: request.stat, now })
      } catch (error) {
        if (error instanceof QuartettMoveError) throw new GameError(409, error.message)
        throw error
      }
      set({ game, notice: null })
      break
    }
    case 'skip': {
      if (!game || game.round !== request.round || !maySkip(game, playerId)) break
      set({ game: skipCard(game, playerId) })
      break
    }
    case 'rules': {
      if (game) throw new GameError(409, 'Die Regeln lassen sich nur in der Lobby ändern.')
      if (playerId !== next.hostId && !hostIsGone(next)) throw new GameError(403, 'Nur die Gastgeber:in kann die Regeln ändern.')
      const { bestOf, targetTricks, roundLimit } = request.rules
      if (next.rules.bestOf !== bestOf || next.rules.targetTricks !== targetTricks || next.rules.roundLimit !== roundLimit) set({ rules: request.rules })
      break
    }
    case 'start': {
      if (game && game.phase !== 'finished') throw new GameError(409, 'Die Runde läuft schon.')
      if (playerId !== next.hostId && !hostIsGone(next)) throw new GameError(403, 'Nur die Gastgeber:in kann starten.')
      const seats = activePlayers(players).slice(0, MAX_PLAYERS)
      if (seats.length < MIN_PLAYERS) throw new GameError(409, `Für ein Spiel braucht es mindestens ${MIN_PLAYERS} Spieler:innen.`)
      if (!context.deck) throw new GameError(500, 'Das Deck konnte nicht geladen werden.')
      const random = context.random ?? Math.random
      game = createGame(seats.map(({ id, name }) => ({ id, name })), [], {
        hands: dealHands(seats.map(({ id }) => id), context.deck, context.playerDecks ?? {}, random),
        ...next.rules,
        specials: request.specials,
        match: request.match,
        now,
        random,
        startingPlayerId: seats[Math.floor(random() * seats.length)].id,
      })
      set({ game: { ...game, id: context.gameId }, notice: null })
      break
    }
    case 'pick': {
      // A turn that already ran out (or a double tap) is not an error, just too late.
      if (!game || game.phase !== 'playing' || game.round !== request.round) break
      if (game.activeId !== playerId) throw new GameError(409, 'Du bist gerade nicht dran.')
      try {
        game = playTrick(game, playerId, request.stat, { now })
      } catch (error) {
        if (error instanceof QuartettMoveError) throw new GameError(409, error.message)
        throw error
      }
      set({ game, notice: null })
      break
    }
    case 'special':
    case 'pass': {
      // Too late is not an error: the trick has already gone on.
      if (!game || game.round !== request.round || (game.phase !== 'playing' && game.phase !== 'reacting')) break
      if (request.action === 'pass' && !pendingReactors(game).includes(playerId)) break
      try {
        game = request.action === 'pass'
          ? passReaction(game, playerId, { now })
          : playSpecial(game, playerId, request.special, { stat: request.stat, now })
      } catch (error) {
        if (error instanceof QuartettMoveError) throw new GameError(409, error.message)
        throw error
      }
      set({ game, notice: null })
      break
    }
    case 'rematch': {
      if (!game || game.phase !== 'finished') break
      players = players.filter((player) => !player.left)
      set({ game: null, players, notice: null })
      next = withHost(next)
      break
    }
    case 'sync':
    case 'reward':
    case 'guest-reward':
      break
  }

  const deleted = activePlayers(next.players).length === 0
  return { room: next, changed: dirty, deleted }
}
