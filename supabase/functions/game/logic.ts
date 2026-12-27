/**
 * Server-side room rules for the `game` edge function. Pure: no database, network
 * or clock access, so it runs the same in Deno and in Node tests.
 */
import {
  advance, announceStat, autoPlay, createGame, handCards, LAY_MS, layCard, MAX_PLAYERS, MIN_PLAYERS, missingLayers,
  playTrick, QuartettMoveError, renamePlayer, shuffle, STAT_KEYS, TURN_MS, winners, type QuartettState, type StatKey,
} from '../../../src/lib/quartett-engine.ts'
import { MATCH_REWARDS, matchResult } from '../../../src/lib/rewards.ts'
import { rollCardCopy } from '../../../src/lib/card-condition.ts'
import { DEFAULT_ROOM_SETTINGS, MODES, type ModeId, type RoomSettings } from '../../../src/lib/game-config.ts'
import {
  AWAY_TURN_MS, MAX_MEMBERS, type GameRequest, type GameResponse, type PublicGame, type PublicRoom,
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
  settings: RoomSettings
  players: PlayerEntry[]
  game: QuartettState | null
  notice: string | null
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
    case 'start':
      return { action, code, playerId, token }
    case 'settings': {
      const raw = field(input, 'settings')
      if (!raw || typeof raw !== 'object') throw new GameError(400, 'Ungültige Einstellungen.')
      const { mode } = raw as Record<string, unknown>
      const settings: Partial<RoomSettings> = {}
      if (mode !== undefined) {
        if (typeof mode !== 'string' || !(mode in MODES)) throw new GameError(400, 'Diesen Modus gibt es nicht.')
        settings.mode = mode as ModeId
      }
      return { action, code, playerId, token, settings }
    }
    case 'lay': {
      const round = field(input, 'round')
      if (typeof round !== 'number' || !Number.isInteger(round) || round < 1) throw new GameError(400, 'Ungültige Runde.')
      return { action, code, playerId, token, cardId: requireString(input, 'cardId', /^[\w-]{1,64}$/, 'Diese Karte gibt es nicht.'), round }
    }
    case 'reward':
      return { action, code, playerId, token, gameId: requireString(input, 'gameId', UUID_RE, 'Ungültiges Spiel.') }
    case 'pick': {
      const stat = field(input, 'stat')
      const round = field(input, 'round')
      if (typeof stat !== 'string' || !STAT_KEYS.includes(stat as StatKey)) throw new GameError(400, 'Diesen Wert gibt es nicht.')
      if (typeof round !== 'number' || !Number.isInteger(round) || round < 1) throw new GameError(400, 'Ungültige Runde.')
      return { action, code, playerId, token, stat: stat as StatKey, round }
    }
    default:
      throw new GameError(400, 'Unbekannte Aktion.')
  }
}

// ── Time ─────────────────────────────────────────────────────────────

/** The real end of the current turn: much shorter when everyone it waits for is away. */
export function turnDeadline(game: QuartettState, players: PlayerEntry[]): number | null {
  if ((game.phase !== 'playing' && game.phase !== 'laying') || game.turnEndsAt === null) return game.turnEndsAt
  const awaited = game.phase === 'laying' ? missingLayers(game) : [game.activeId]
  const present = awaited.some((id) => players.some((player) => player.id === id && !player.away && !player.left))
  if (present) return game.turnEndsAt
  return game.turnEndsAt - (game.phase === 'laying' ? LAY_MS : TURN_MS) + AWAY_TURN_MS
}

/**
 * Applies every timer that has run out by `now`: ends reveals and auto-plays expired turns.
 * Each step uses the time the timer actually ran out, so a late request replays history correctly.
 */
export function catchUp(game: QuartettState, players: PlayerEntry[], now: number): QuartettState {
  let current = game
  for (let step = 0; step < 400; step += 1) {
    if (current.phase === 'reveal' && current.revealEndsAt !== null && now >= current.revealEndsAt) {
      current = advance(current, { now: current.revealEndsAt })
      continue
    }
    const deadline = turnDeadline(current, players)
    if ((current.phase === 'playing' || current.phase === 'laying') && deadline !== null && now >= deadline) {
      current = autoPlay(current, { now: deadline })
      continue
    }
    break
  }
  return current
}

// ── Views ────────────────────────────────────────────────────────────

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
    targetTricks: game.targetTricks ?? null,
    tricks: game.tricks,
    lastTrick: game.lastTrick && {
      ...game.lastTrick,
      plays: game.lastTrick.plays.map((play) => ({ playerId: play.playerId, card: game.cards[play.cardId], value: play.value })),
    },
    turnEndsAt: turnDeadline(game, players),
    revealEndsAt: game.revealEndsAt,
    ranking: game.ranking,
    winners: winners(game),
    id: game.id ?? null,
    handMode: game.handMode && { stat: game.handMode.stat, laid: Object.keys(game.handMode.laid), won: game.handMode.won },
  }
}

/** Rooms stored before a settings change may carry unknown or missing keys. */
function roomSettings(settings: Partial<RoomSettings> | null | undefined): RoomSettings {
  const mode = settings?.mode
  return { mode: mode && mode in MODES ? mode : DEFAULT_ROOM_SETTINGS.mode }
}

export function publicRoom(room: RoomRecord): PublicRoom {
  return {
    code: room.code,
    version: room.version,
    hostId: room.hostId,
    settings: roomSettings(room.settings),
    notice: room.notice,
    players: room.players.map(({ id, name, joinedAt, away, left }) => ({ id, name, joinedAt, away, left })),
    game: room.game ? publicGame(room.game, room.players) : null,
  }
}

/** What only the caller may see: their top card, or in hand mode their hand. */
export function privateView(room: RoomRecord, playerId: string): Pick<GameResponse, 'hand' | 'handCards' | 'laidCardId'> {
  const game = room.game
  if (game?.handMode) {
    if ((game.phase !== 'playing' && game.phase !== 'laying') || !game.seats.includes(playerId)) return {}
    return { handCards: handCards(game, playerId), laidCardId: game.handMode.laid[playerId] ?? null }
  }
  const hand = handFor(room, playerId)
  return hand === undefined ? {} : { hand }
}

/** The caller's top card while they choose; undefined when there is nothing to show. */
export function handFor(room: RoomRecord, playerId: string): Card | null | undefined {
  const game = room.game
  if (!game || game.phase !== 'playing' || !game.seats.includes(playerId)) return undefined
  const cardId = game.piles[playerId][0]
  return cardId ? game.cards[cardId] : null
}

// ── Rewards ─────────────────────────────────────────────────────

/** Rows for `game_rewards`. Whoever left the game early gets nothing. */
export function gameRewards(room: RoomRecord): { game_id: string; player_id: string; token_hash: string; amount: number }[] {
  const { game } = room
  if (!game?.id || game.phase !== 'finished') return []
  const top = winners(game)
  return game.seats.flatMap((id) => {
    const player = room.players.find((entry) => entry.id === id)
    if (!player || player.left) return []
    return [{ game_id: game.id!, player_id: id, token_hash: player.tokenHash, amount: MATCH_REWARDS[matchResult(top, id)] }]
  })
}

// ── Decks ───────────────────────────────────────────────────────

/**
 * Everyone's cards for one game. Accounts play a random draw from their own deck; what is
 * missing, and everything for guests, comes from the catalogue. Within one player's cards a
 * motif never repeats; two players may bring the same one, so ids are made unique per seat.
 */
export function dealHands(
  seats: string[], catalogue: Card[], decks: Record<string, Card[]>, deckSize: number, random: () => number,
): Record<string, Card[]> {
  const perPlayer = Math.floor(Math.min(deckSize, catalogue.length) / seats.length)
  const own = Object.fromEntries(seats.map((id) => {
    const unique = [...new Map((decks[id] ?? []).map((card) => [card.id, card])).values()]
    return [id, shuffle(unique, random).slice(0, perPlayer)]
  }))
  const used = new Set(Object.values(own).flat().map((card) => card.id))
  const pool = shuffle(catalogue, random)
  return Object.fromEntries(seats.map((id, seat) => {
    const cards = [...own[id]]
    const add = (candidates: Card[]) => {
      for (const card of candidates) {
        if (cards.length >= perPlayer) return
        if (cards.some((entry) => entry.id === card.id)) continue
        used.add(card.id)
        // Guests own no copies, so a catalogue card gets a condition of its own for this game.
        cards.push(rollCardCopy(card, random))
      }
    }
    add(pool.filter((card) => !used.has(card.id)))
    // A small catalogue may run out of motifs nobody else holds.
    add(pool)
    return [id, shuffle(cards, random).map((card) => ({ ...card, id: `${seat}-${card.id}` }))]
  }))
}

// ── Actions ──────────────────────────────────────────────────────────

export function createRoom(code: string, player: { id: string; name: string; tokenHash: string; userId?: string | null }, now: number): RoomRecord {
  return {
    code,
    hostId: player.id,
    settings: { ...DEFAULT_ROOM_SETTINGS },
    players: [{ ...player, joinedAt: now, away: false, left: false }],
    game: null,
    notice: null,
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
  /** Own decks by player id, loaded for `start`. */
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
      set({ players })
      next = withHost(next)
      break
    }
    case 'settings': {
      if (playerId !== next.hostId) throw new GameError(403, 'Nur die Gastgeber:in kann das ändern.')
      if (game) throw new GameError(409, 'Während einer Runde lässt sich das nicht ändern.')
      set({ settings: roomSettings({ ...next.settings, ...request.settings }) })
      break
    }
    case 'start': {
      if (game && game.phase !== 'finished') throw new GameError(409, 'Die Runde läuft schon.')
      if (playerId !== next.hostId && !hostIsGone(next)) throw new GameError(403, 'Nur die Gastgeber:in kann starten.')
      const seats = activePlayers(players).slice(0, MAX_PLAYERS)
      if (seats.length < MIN_PLAYERS) throw new GameError(409, `Für ein Spiel braucht es mindestens ${MIN_PLAYERS} Spieler:innen.`)
      if (!context.deck) throw new GameError(500, 'Das Deck konnte nicht geladen werden.')
      const random = context.random ?? Math.random
      const mode = MODES[roomSettings(next.settings).mode]
      game = createGame(seats.map(({ id, name }) => ({ id, name })), [], {
        hands: dealHands(seats.map(({ id }) => id), context.deck, context.playerDecks ?? {}, mode.deckSize, random),
        maxRounds: mode.maxRounds,
        targetTricks: mode.targetTricks,
        handMode: mode.handMode,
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
        game = game.handMode ? announceStat(game, playerId, request.stat, { now }) : playTrick(game, playerId, request.stat, { now })
      } catch (error) {
        if (error instanceof QuartettMoveError) throw new GameError(409, error.message)
        throw error
      }
      set({ game, notice: null })
      break
    }
    case 'lay': {
      // Too late or already laid is not an error: the current state answers it.
      if (!game || game.phase !== 'laying' || game.round !== request.round || !missingLayers(game).includes(playerId)) break
      try {
        game = layCard(game, playerId, request.cardId, { now })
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
      break
  }

  const deleted = activePlayers(next.players).length === 0
  return { room: next, changed: dirty, deleted }
}
