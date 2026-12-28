/**
 * Wire format between the browser and the `game` edge function.
 * Shared by both sides; relative imports only so Deno can load it.
 */
import type { Card } from '../types/index.ts'
import type { AugmentId } from './augments.ts'
import type { MatchRules } from './game-config.ts'
import type { MatchState, SpecialProgress, StatKey, TrickResult } from './quartett-engine.ts'
import type { PlayedSpecial, SpecialId } from './specials.ts'

/** Players allowed in one room: up to MAX_PLAYERS seats plus a waiting list. */
export const MAX_MEMBERS = 8
/** An away player's turn is played for them after this long. */
export const AWAY_TURN_MS = 2_500
/** Once only away players still have to pick an augment, they get this long from the end of the game. */
export const AWAY_AUGMENT_MS = 10_000
export const ROOM_CHANNEL_PREFIX = 'mq-room-'
export const ROOM_BROADCAST_EVENT = 'room'

export type GameRequest =
  | { action: 'create'; playerId: string; token: string; name: string }
  | { action: 'peek'; code: string }
  | { action: 'join'; code: string; playerId: string; token: string; name: string }
  | { action: 'sync' | 'leave' | 'away' | 'rematch'; code: string; playerId: string; token: string }
  /** `specials` and `match` say that this browser can show Special Actions and a best of seven with augments; older tabs do not send them. */
  | { action: 'start'; code: string; playerId: string; token: string; specials?: boolean; match?: boolean }
  /** Lobby: length of the match and of a game. Host only. */
  | { action: 'rules'; code: string; playerId: string; token: string; rules: MatchRules }
  /** Between two games: picks an offered augment. `game` is the finished game's number, `stat` only for Stammplatz. */
  | { action: 'augment'; code: string; playerId: string; token: string; augment: AugmentId; stat?: StatKey; game: number }
  /** Seitenschläfer: puts the own card back and plays the next one. */
  | { action: 'skip'; code: string; playerId: string; token: string; round: number }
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
  /** Reactions only appear here once everyone has decided. */
  active: PlayedSpecial[]
  /** Reaction window: the announced stat and who can still answer. */
  announced: StatKey | null
  reactors: string[]
}

/** Everything about a game that every player may see. Piles stay on the server. */
export interface PublicGame {
  phase: 'playing' | 'reacting' | 'reveal' | 'augment' | 'finished'
  seats: string[]
  names: Record<string, string>
  counts: Record<string, number>
  pot: number
  activeId: string
  round: number
  maxRounds: number
  /** Tricks it takes to win. Missing in games started before targets existed. */
  targetTricks?: number
  roundLimit?: number
  firstRound?: number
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
  /** Missing in single games. */
  match?: PublicMatch | null
  /** Seitenschläfer: who put a card back in this round. */
  skippers?: string[]
  /** Röntgenblick: everyone who sees the others' cards in this round. */
  watchers?: string[]
}

/** Score, augments and offers of a match are public. */
export type PublicMatch = Omit<MatchState, 'decks' | 'seed'>

export interface PublicRoom {
  code: string
  version: number
  hostId: string
  notice: string | null
  /** Rules of the next match. Missing on a server where they cannot be set yet. */
  rules?: MatchRules
  players: PublicPlayer[]
  game: PublicGame | null
}

export interface GameResponse {
  room: PublicRoom
  /** The caller's own top card; only for players with a seat in a running game. */
  hand?: Card | null
  /** Röntgenblick: the others' top cards by player id. */
  seen?: Record<string, Card>
  /** Seitenschläfer: the caller may put their card back. */
  canSkip?: boolean
  /** Reaction window: what the caller has chosen, still secret for the others. */
  reaction?: PlayedSpecial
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
