import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { shuffle } from '../../../src/lib/quartett-engine.ts'
import { MIN_DECK_CARDS, MODES, type RoomSettings } from '../../../src/lib/game-config.ts'
import { ROOM_BROADCAST_EVENT, ROOM_CHANNEL_PREFIX, type GameRequest, type GameResponse, type RewardResponse } from '../../../src/lib/game-protocol.ts'
import type { Card, Rarity } from '../../../src/types/index.ts'
import {
  applyAction, CODE_ALPHABET, createRoom, gameRewards, GameError, parseRequest, privateView, publicRoom, type RoomRecord,
} from './logic.ts'

/**
 * Authoritative Quartett rooms. Guests prove who they are with a random token whose
 * sha256 is stored per room; the room table is only reachable with the service role.
 */

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const ROOM_TTL_HOURS = 12
/** Guests can still claim their coins after creating an account; matches MAX_AGE_MS in pending-rewards.ts. */
const REWARD_TTL_HOURS = 7 * 24
const MAX_WRITE_ATTEMPTS = 4

type RoomRow = {
  code: string
  host_id: string
  settings: RoomSettings
  players: RoomRecord['players']
  game: RoomRecord['game']
  notice: string | null
  version: number
}

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: cors })
}

function background(task: Promise<unknown>) {
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil(promise: Promise<unknown>): void } }).EdgeRuntime
  if (runtime) runtime.waitUntil(task)
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(5))
  return Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('')
}

function toRecord(row: RoomRow): RoomRecord {
  return {
    code: row.code, hostId: row.host_id, settings: row.settings, players: row.players ?? [],
    game: row.game, notice: row.notice, version: row.version,
  }
}

function toRow(room: RoomRecord) {
  return {
    host_id: room.hostId, settings: room.settings, players: room.players, game: room.game, notice: room.notice,
    updated_at: new Date().toISOString(),
  }
}

type CardRow = {
  id: string; name: string; description: string; rarity: Rarity; image_url: string; location: string; city: string; country: string
  stat_witterung: number; stat_flecken: number; stat_ambiente: number; stat_komfort: number; stat_charakter: number
  photographer_id: string; photographer_username: string | null; created_at: string
}

/** The approved cards from the catalogue, shuffled and cut to the mode's deck size. */
async function loadDeck(admin: SupabaseClient, settings: RoomSettings): Promise<Card[]> {
  const { deckSize } = MODES[settings.mode] ?? MODES.classic
  const { data, error } = await admin.from('cards')
    .select('id,name,description,rarity,image_url,location,city,country,stat_witterung,stat_flecken,stat_ambiente,stat_komfort,stat_charakter,photographer_id,photographer_username,created_at')
    .eq('is_approved', true)
    .limit(500)
  if (error) {
    console.error('deck', error.message)
    throw new GameError(503, 'Die Karten konnten gerade nicht geladen werden. Bitte versuch es gleich noch einmal.')
  }
  const cards: Card[] = ((data ?? []) as CardRow[]).map((row) => ({
    id: row.id, name: row.name, description: row.description, rarity: row.rarity, image_url: row.image_url,
    location: row.location, city: row.city, country: row.country,
    stats: { witterung: row.stat_witterung, flecken: row.stat_flecken, ambiente: row.stat_ambiente, komfort: row.stat_komfort, charakter: row.stat_charakter },
    photographer_id: row.photographer_id, photographer_username: row.photographer_username ?? 'Community',
    created_at: row.created_at, is_approved: true, report_count: 0, attributes: [],
  }))
  if (cards.length < MIN_DECK_CARDS) {
    throw new GameError(409, `Für ein Spiel braucht es mindestens ${MIN_DECK_CARDS} freigegebene Karten im Katalog.`)
  }
  return shuffle(cards).slice(0, deckSize)
}

async function broadcast(url: string, serviceKey: string, room: RoomRecord, serverNow: number) {
  const response = await fetch(`${url}/realtime/v1/api/broadcast`, {
    method: 'POST',
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: [{
        topic: `${ROOM_CHANNEL_PREFIX}${room.code}`,
        event: ROOM_BROADCAST_EVENT,
        payload: { room: publicRoom(room), serverNow },
        private: false,
      }],
    }),
  })
  if (!response.ok) console.error('broadcast failed', response.status, await response.text())
}

function respond(room: RoomRecord, request: GameRequest, serverNow: number) {
  const body: GameResponse = { room: publicRoom(room), serverNow }
  if (request.action !== 'peek') Object.assign(body, privateView(room, request.playerId))
  return json(body)
}

/** Idempotent, so a request that failed halfway can simply be repeated. */
async function recordRewards(admin: SupabaseClient, room: RoomRecord) {
  const rewards = gameRewards(room)
  if (rewards.length === 0) return
  const { error } = await admin.from('game_rewards').upsert(rewards, { onConflict: 'game_id,player_id', ignoreDuplicates: true })
  if (error) throw error
}

/**
 * Credits a reward to the signed-in account. The room may already have moved on to a rematch
 * or be gone: the row written at the end of the game is what counts.
 */
async function creditReward(admin: SupabaseClient, request: Extract<GameRequest, { action: 'reward' }>, authorization: string | null) {
  const accessToken = authorization?.replace(/^Bearer\s+/i, '') ?? ''
  const { data: { user } } = await admin.auth.getUser(accessToken)
  if (!user) throw new GameError(401, 'Melde dich an, um Münzen auf deinem Konto zu sammeln.')

  const { data: row, error: roomError } = await admin.from('game_rooms').select('code,host_id,settings,players,game,notice,version').eq('code', request.code).maybeSingle()
  if (roomError) throw roomError
  if (row && (row as RoomRow).game?.id === request.gameId) await recordRewards(admin, toRecord(row as RoomRow))

  const { data, error } = await admin.rpc('credit_game_reward', {
    p_game_id: request.gameId, p_player_id: request.playerId, p_token_hash: await sha256(request.token), p_user_id: user.id,
  })
  if (error) throw error
  if (!data) throw new GameError(409, 'Für dieses Spiel gibt es keine Belohnung auf diesem Konto.')
  return json(data as RewardResponse)
}

async function createNewRoom(admin: SupabaseClient, request: Extract<GameRequest, { action: 'create' }>) {
  const tokenHash = await sha256(request.token)
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const room = createRoom(newCode(), { id: request.playerId, name: request.name, tokenHash }, Date.now())
    const { error } = await admin.from('game_rooms').insert({ code: room.code, version: room.version, ...toRow(room) })
    if (!error) {
      const cutoff = new Date(Date.now() - ROOM_TTL_HOURS * 3_600_000).toISOString()
      background(admin.from('game_rooms').delete().lt('updated_at', cutoff).then(({ error: cleanupError }) => {
        if (cleanupError) console.error('room cleanup', cleanupError.message)
      }))
      const rewardCutoff = new Date(Date.now() - REWARD_TTL_HOURS * 3_600_000).toISOString()
      background(admin.from('game_rewards').delete().is('credited_at', null).lt('created_at', rewardCutoff).then(({ error: cleanupError }) => {
        if (cleanupError) console.error('reward cleanup', cleanupError.message)
      }))
      return room
    }
    if (error.code !== '23505') throw error
  }
  throw new GameError(503, 'Gerade ist kein freier Raum-Code zu finden. Bitte versuch es gleich noch mal.')
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Nur POST ist erlaubt.' }, 405)
  const url = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !serviceKey) return json({ error: 'Supabase-Serverkonfiguration fehlt.' }, 503)
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

  try {
    let body: unknown
    try {
      // Beacons (tab closed) arrive as text/plain.
      body = JSON.parse(await req.text())
    } catch {
      throw new GameError(400, 'Ungültige Anfrage.')
    }
    const request = parseRequest(body)

    if (request.action === 'create') {
      const room = await createNewRoom(admin, request)
      return respond(room, request, Date.now())
    }

    if (request.action === 'reward') return await creditReward(admin, request, req.headers.get('Authorization'))

    const tokenHash = request.action === 'peek' ? undefined : await sha256(request.token)
    let deck: Card[] | undefined

    for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt += 1) {
      const { data, error } = await admin.from('game_rooms').select('code,host_id,settings,players,game,notice,version').eq('code', request.code).maybeSingle()
      if (error) throw error
      if (!data) throw new GameError(404, 'Diesen Raum gibt es nicht mehr.')
      const current = toRecord(data as RoomRow)

      if (request.action === 'start' && !deck) deck = await loadDeck(admin, current.settings)
      const now = Date.now()
      const result = applyAction(current, request, { now, tokenHash, deck, gameId: crypto.randomUUID() })
      if (!result.changed) return respond(result.room, request, now)

      const next = { ...result.room, version: current.version + 1 }
      if (result.deleted) {
        await admin.from('game_rooms').delete().eq('code', current.code).eq('version', current.version)
        return respond(next, request, now)
      }
      const { data: written, error: writeError } = await admin.from('game_rooms')
        .update({ ...toRow(next), version: next.version })
        .eq('code', current.code)
        .eq('version', current.version)
        .select('code')
        .maybeSingle()
      if (writeError) throw writeError
      if (!written) continue // Someone else changed the room meanwhile: read again and retry.

      // The move is saved; a failed write here is made up for by the `reward` action.
      if (next.game?.phase === 'finished') {
        await recordRewards(admin, next).catch((rewardError) => console.error('rewards', rewardError))
      }

      background(broadcast(url, serviceKey, next, now).catch((broadcastError) => console.error('broadcast', broadcastError)))
      return respond(next, request, now)
    }
    throw new GameError(409, 'Viel los gerade – bitte versuch es noch mal.')
  } catch (error) {
    if (error instanceof GameError) return json({ error: error.message }, error.status)
    console.error('game function', error)
    return json({ error: 'Im Spiel ist ein Fehler aufgetreten.' }, 500)
  }
})
