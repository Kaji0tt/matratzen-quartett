import type { GameRequest, GameResponse, RewardResponse } from '@/lib/game-protocol'
import { getPlayerId, getPlayerToken } from '@/lib/room'
import { supabase } from '@/lib/supabase'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL ?? ''
const publicKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || ''
const endpoint = `${supabaseUrl}/functions/v1/game`

export class GameApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

type WithoutIdentity<T> = T extends unknown ? Omit<T, 'playerId' | 'token'> : never
export type GameCall = WithoutIdentity<GameRequest>

function withIdentity(call: GameCall): GameRequest {
  if (call.action === 'peek') return call
  return { ...call, playerId: getPlayerId(), token: getPlayerToken() } as GameRequest
}

async function post<T>(call: GameCall, bearer: string): Promise<T> {
  let response: Response
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { apikey: publicKey, Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(withIdentity(call)),
    })
  } catch {
    throw new GameApiError(0, 'Keine Verbindung zum Spielserver. Prüfe dein Internet.')
  }
  const body = await response.json().catch(() => null) as (T & { error?: string }) | null
  if (!response.ok || !body) throw new GameApiError(response.status, body?.error ?? 'Der Spielserver hat nicht geantwortet.')
  return body
}

/** Sends one action to the `game` edge function, signed with this browser's player token. */
export async function callGame(call: Exclude<GameCall, { action: 'reward' | 'guest-reward' }>): Promise<GameResponse> {
  // Taking a seat also tells the server the account, so the game uses its decks.
  const account = call.action === 'create' || call.action === 'join'
    ? (await supabase.auth.getSession()).data.session?.access_token
    : undefined
  return post<GameResponse>(call, account ?? publicKey)
}

/** Unlocks the cards of a finished game for the signed-in account. The server hands them out only once. */
export async function claimReward(code: string, gameId: string): Promise<RewardResponse> {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) throw new GameApiError(401, 'Deine Anmeldung ist abgelaufen.')
  return post<RewardResponse>({ action: 'reward', code, gameId }, session.access_token)
}

/** Opens the cards of a finished game without an account; asking again brings the same ones. */
export async function openGuestReward(code: string, gameId: string): Promise<RewardResponse> {
  return post<RewardResponse>({ action: 'guest-reward', code, gameId }, publicKey)
}

/** Fire-and-forget when the tab goes away, so the others don't wait for a closed tab. */
export function sendAway(code: string): void {
  const body = JSON.stringify(withIdentity({ action: 'away', code }))
  if (navigator.sendBeacon?.(endpoint, new Blob([body], { type: 'text/plain' }))) return
  void fetch(endpoint, { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(() => undefined)
}
