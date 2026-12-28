/**
 * Wire format between the browser and the `game` edge function.
 * Shared by both sides; relative imports only so Deno can load it.
 */
import type { Card } from '../types/index.ts'
import type { TargetTricks } from './game-config.ts'
import type { SpecialProgress, StatKey, TrickResult } from './quartett-engine.ts'
import type { PlayedSpecial, SpecialId } from './specials.ts'

/** Players allowed in one room: up to MAX_PLAYERS seats plus a waiting list. */
export const MAX_MEMBERS = 8
/** An away player's turn is played for them after this long. */
export const AWAY_TURN_MS = 2_500
export const ROOM_CHANNEL_PREFIX = 'mq-room-'
export const ROOM_BROADCAST_EVENT = 'room'

export type GameRequest =
  | { action: 'create'; playerId: string; token: string; name: string }
  | { action: 'peek'; code: string }
  | { action: 'join'; code: string; playerId: string; token: string; name: string }
  | { action: 'sync' | 'leave' | 'away' | 'rematch'; code: string; playerId: string; token: string }
  /** `specials` says that this browser can show Special Actions; older tabs do not send it. */
  | { action: 'start'; code: string; playerId: string; token: string; specials?: boolean }
  /** Lobby: how many tricks win the next game. Host only. */
  | { action: 'target'; code: string; playerId: string; token: string; targetTricks: TargetTricks }
  /** Plays an unlocked Special Action. `stat` only for Sperrmüll before a value is announced. */
  | { action: 'special'; code: string; playerId: string; token: string; special: SpecialId; stat?: StatKey; round: number }
  /** Reaction window: go on without a Special Action. */
  | { action: 'pass'; code: string; playerId: string; token: string; round: number }
  | { action: 'rename'; code: string; playerId: string; token: string; name: string }
  | { action: 'pick'; code: string; playerId: string; token: string; stat: StatKey; round: number }
  /** Credits a finished game to the signed-in account; needs the user's access token. */
  | { action: 'reward'; code: string; playerId: string; token: string; gameId: string }
  /** Opens the cards of a finished game without an account. A later `reward` moves the same copies to one. */
  | { action: 'guest-reward'; code: string; playerId: string; token: string; gameId: string }

export type GameAction = GameRequest['action']

export interface PublicPlayer {
  id: string
  name: string
  joinedAt: number
  /** Tab closed or hidden: turns are played automatically. */
  away: boolean
  /** Left during a game; removed at the next rematch. */
  left: boolean
}

export interface PublicTrickPlay {
  playerId: string
  card: Card
  value: number
}

export interface PublicTrick extends Omit<TrickResult, 'plays'> {
  plays: PublicTrickPlay[]
}

/** Special Actions are public: what everyone has unlocked, is close to and has played in this trick. */
export interface PublicSpecials {
  ready: Record<string, SpecialId[]>
  progress: SpecialProgress
  /** Sperrmüll each player has played. Missing on a server that does not count per player yet. */
  junkPlayed?: Record<string, number>
  active: PlayedSpecial[]
  /** Reaction window: the announced stat and who can still answer. */
  announced: StatKey | null
  reactors: string[]
}

/** Everything about a game that every player may see. Piles stay on the server. */
export interface PublicGame {
  phase: 'playing' | 'reacting' | 'reveal' | 'finished'
  seats: string[]
  names: Record<string, string>
  counts: Record<string, number>
  pot: number
  activeId: string
  round: number
  maxRounds: number
  /** Tricks it takes to win. Missing in games started before targets existed. */
  targetTricks?: number
  tricks: Record<string, number>
  lastTrick: PublicTrick | null
  turnEndsAt: number | null
  revealEndsAt: number | null
  ranking: string[]
  winners: string[]
  /** Set once the game is over: whose reward is it for? */
  id?: string | null
  /** Missing in games without Special Actions. */
  specials?: PublicSpecials | null
}

export interface PublicRoom {
  code: string
  version: number
  hostId: string
  notice: string | null
  /** Tricks it takes to win the next game. Missing on a server without targets. */
  targetTricks?: TargetTricks
  players: PublicPlayer[]
  game: PublicGame | null
}

export interface GameResponse {
  room: PublicRoom
  /** The caller's own top card; only for players with a seat in a running game. */
  hand?: Card | null
  serverNow: number
}

export interface RoomBroadcast {
  room: PublicRoom
  serverNow: number
}

/** Answer to the `reward` and `guest-reward` actions. */
export interface RewardResponse {
  /** The unlocked copies. Empty for games credited before cards were handed out, or with an empty catalogue. */
  cards: Card[]
}
