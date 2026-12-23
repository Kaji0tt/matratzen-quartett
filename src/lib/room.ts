/** Room codes, guest identity and invite links for the multiplayer rooms. */

// No 0/O, 1/I/L: codes are read out loud and typed on phones.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const ROOM_CODE_LENGTH = 5
const CODE_PATTERN = new RegExp(`^[${CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`)

const PLAYER_ID_KEY = 'mq-player-id'
const PLAYER_NAME_KEY = 'mq-player-name'
const PLAYER_TOKEN_KEY = 'mq-player-token'
const JOINED_KEY_PREFIX = 'mq-joined:'
export const MAX_NAME_LENGTH = 20

export const GUEST_NAMES = [
  'Lattenrost-Larry', 'Federkern-Fee', 'Sperrmüll-Sascha', 'Topper-Tina', 'Kaltschaum-Kai',
  'Bettkante-Berta', 'Bordstein-Boris', 'Matratzen-Mo', 'Kiez-Kissen', 'Daunen-Dana',
  'Sprungfeder-Sam', 'Lattenrost-Lotte', 'Futon-Fritz', 'Wasserbett-Wanda', 'Schaumstoff-Sven',
]

function randomInt(max: number): number {
  const crypto = globalThis.crypto
  if (crypto?.getRandomValues) {
    const value = new Uint32Array(1)
    crypto.getRandomValues(value)
    return value[0] % max
  }
  return Math.floor(Math.random() * max)
}

/** Upper-cases and strips spaces and dashes; returns null for anything that is no room code. */
export function normalizeRoomCode(value: string): string | null {
  const code = value.trim().toUpperCase().replace(/[\s-]/g, '')
  return CODE_PATTERN.test(code) ? code : null
}

/** Accepts a bare code or a pasted invite link. */
export function readRoomCodeInput(value: string): string | null {
  const match = value.match(/\/r\/([A-Za-z0-9]+)/)
  return normalizeRoomCode(match ? match[1] : value)
}

export function inviteUrl(code: string): string {
  return `${window.location.origin}/r/${code}`
}

export function randomGuestName(exclude?: string): string {
  const options = GUEST_NAMES.filter((name) => name !== exclude)
  return options[randomInt(options.length)]
}

export function cleanPlayerName(value: string): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH)
}

function storage(kind: 'local' | 'session'): Storage | null {
  try {
    return kind === 'local' ? window.localStorage : window.sessionStorage
  } catch {
    return null
  }
}

export function getPlayerId(): string {
  const store = storage('local')
  const existing = store?.getItem(PLAYER_ID_KEY)
  if (existing) return existing
  const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
  store?.setItem(PLAYER_ID_KEY, id)
  return id
}

/**
 * Secret that proves to the game server that this browser owns its seat.
 * Only its hash is stored on the server.
 */
export function getPlayerToken(): string {
  const store = storage('local')
  const existing = store?.getItem(PLAYER_TOKEN_KEY)
  if (existing && /^[0-9a-f]{64}$/.test(existing)) return existing
  const bytes = new Uint8Array(32)
  globalThis.crypto.getRandomValues(bytes)
  const token = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  store?.setItem(PLAYER_TOKEN_KEY, token)
  return token
}

export function getStoredPlayerName(): string | null {
  return storage('local')?.getItem(PLAYER_NAME_KEY) ?? null
}

export function storePlayerName(name: string): void {
  storage('local')?.setItem(PLAYER_NAME_KEY, name)
}

/** Remembers for this tab that the player already joined, so a reload skips the join screen. */
export function markRoomJoined(code: string): void {
  storage('session')?.setItem(`${JOINED_KEY_PREFIX}${code}`, '1')
}

export function hasJoinedRoom(code: string): boolean {
  return storage('session')?.getItem(`${JOINED_KEY_PREFIX}${code}`) === '1'
}

export function forgetRoom(code: string): void {
  storage('session')?.removeItem(`${JOINED_KEY_PREFIX}${code}`)
}

const AVATAR_GRADIENTS = [
  'linear-gradient(145deg, #a855f7, #6263ff)',
  'linear-gradient(145deg, #22d3ee, #2563eb)',
  'linear-gradient(145deg, #f472b6, #a855f7)',
  'linear-gradient(145deg, #fbbf24, #ea580c)',
  'linear-gradient(145deg, #34d399, #0e7490)',
  'linear-gradient(145deg, #fb7185, #be123c)',
]

export function avatarGradient(playerId: string): string {
  let hash = 0
  for (const char of playerId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length]
}

export function initial(name: string): string {
  return (name.trim().charAt(0) || '?').toUpperCase()
}
