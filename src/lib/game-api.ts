import type { GameRequest, GameResponse } from '@/lib/game-protocol'
import { getPlayerId, getPlayerToken } from '@/lib/room'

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

/** Sends one action to the `game` edge function, signed with this browser's player token. */
export async function callGame(call: GameCall): Promise<GameResponse> {
  let response: Response
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { apikey: publicKey, Authorization: `Bearer ${publicKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(withIdentity(call)),
    })
  } catch {
    throw new GameApiError(0, 'Keine Verbindung zum Spielserver. Prüfe dein Internet.')
  }
  const body = await response.json().catch(() => null) as (GameResponse & { error?: string }) | null
  if (!response.ok || !body) throw new GameApiError(response.status, body?.error ?? 'Der Spielserver hat nicht geantwortet.')
  return body
}

/** Fire-and-forget when the tab goes away, so the others don't wait for a closed tab. */
export function sendAway(code: string): void {
  const body = JSON.stringify(withIdentity({ action: 'away', code }))
  if (navigator.sendBeacon?.(endpoint, new Blob([body], { type: 'text/plain' }))) return
  void fetch(endpoint, { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(() => undefined)
}
