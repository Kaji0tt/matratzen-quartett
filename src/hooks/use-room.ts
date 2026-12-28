import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { callGame, GameApiError, sendAway, type GameCall as AnyGameCall } from '@/lib/game-api'
import {
  ROOM_BROADCAST_EVENT, ROOM_CHANNEL_PREFIX, type GameResponse, type PublicPlayer, type PublicRoom, type RoomBroadcast,
} from '@/lib/game-protocol'
import { MAX_PLAYERS, type StatKey } from '@/lib/quartett-engine'
import type { AugmentId } from '@/lib/augments'
import type { MatchRules } from '@/lib/game-config'
import type { PlayedSpecial, SpecialId } from '@/lib/specials'
import { getPlayerId } from '@/lib/room'
import { toast } from '@/hooks/use-toast'
import type { Card } from '@/types'

type GameCall = Exclude<AnyGameCall, { action: 'reward' | 'guest-reward' }>

/**
 * One multiplayer room. The `game` edge function owns the rules and the hidden piles;
 * this hook only sends actions, applies the public state the server broadcasts over
 * Realtime, fetches the player's own top card and nudges the server when a timer ran out.
 * Realtime presence is used for the online dots only.
 */

export interface RoomMember extends PublicPlayer {
  online: boolean
  host: boolean
}

/** What only this player may see: the own top card and what their augments bring. */
interface PrivateHand {
  round: number
  /** How many had put a card back by then: it changes what Röntgenblick shows. */
  skips: number
  version: number
  card: Card | null
  seen: Record<string, Card> | null
  canSkip: boolean
  reaction: PlayedSpecial | null
}

export type RoomStatus = 'connecting' | 'connected' | 'error'

/** Extra wait per player before nudging the server, so usually only one client does it. */
const TICK_STAGGER_MS = 1_500
const TICK_GRACE_MS = 200

export function useRoom(code: string, { joined, name }: { joined: boolean; name: string }) {
  const me = useMemo(() => getPlayerId(), [])
  const [room, setRoom] = useState<PublicRoom | null>(null)
  const [hand, setHand] = useState<PrivateHand | null>(null)
  const [online, setOnline] = useState<ReadonlySet<string>>(() => new Set())
  const [status, setStatus] = useState<RoomStatus>('connecting')
  const [connection, setConnection] = useState(0)
  const [missing, setMissing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [clockOffset, setClockOffset] = useState(0)
  const [busy, setBusy] = useState<GameCall['action'] | null>(null)

  const roomRef = useRef<PublicRoom | null>(null)
  const handKeyRef = useRef<string | null>(null)
  const nameRef = useRef(name)
  useEffect(() => { nameRef.current = name }, [name])

  const accept = useCallback((next: PublicRoom, serverNow?: number) => {
    const current = roomRef.current
    if (current && next.version < current.version) return
    roomRef.current = next
    setRoom(next)
    setMissing(false)
    setLoadError(null)
    if (typeof serverNow === 'number') setClockOffset(serverNow - Date.now())
  }, [])

  const takeHand = useCallback((response: GameResponse) => {
    const { version, game } = response.room
    const round = game?.round
    if (round === undefined || response.hand === undefined) return
    // An older answer may arrive late: never go back a round, or to a card that was put back.
    setHand((current) => current && current.round === roomRef.current?.game?.round && (current.round > round || (current.round === round && current.version > version))
      ? current
      : { round, skips: game?.skippers?.length ?? 0, version, card: response.hand ?? null, seen: response.seen ?? null, canSkip: !!response.canSkip, reaction: response.reaction ?? null })
  }, [])

  const send = useCallback(async (call: GameCall, { quiet = false } = {}): Promise<GameResponse | null> => {
    try {
      const response = await callGame(call)
      accept(response.room, response.serverNow)
      takeHand(response)
      return response
    } catch (error) {
      if (error instanceof GameApiError && error.status === 404) setMissing(true)
      else if (!quiet) toast({ title: error instanceof Error ? error.message : 'Das hat nicht geklappt.', variant: 'destructive' })
      return null
    }
  }, [accept, takeHand])

  // First contact: guests on the invite page only look, players join (idempotent).
  // The name is sent once here; later changes go through `rename` below.
  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const response = await callGame(joined ? { action: 'join', code, name: nameRef.current } : { action: 'peek', code })
        if (cancelled) return
        accept(response.room, response.serverNow)
        takeHand(response)
      } catch (error) {
        if (cancelled) return
        if (error instanceof GameApiError && error.status === 404) setMissing(true)
        else setLoadError(error instanceof Error ? error.message : 'Der Raum konnte nicht geladen werden.')
      }
    }
    void load()
    return () => { cancelled = true }
  }, [code, joined, accept, takeHand])

  // Realtime: public room updates from the server, presence for the online dots.
  useEffect(() => {
    const topic = `${ROOM_CHANNEL_PREFIX}${code}`
    let cancelled = false
    let channel: RealtimeChannel | null = null

    const connect = async () => {
      // supabase-js returns an existing channel for the same topic, even one still closing.
      const stale = supabase.getChannels().find((existing) => existing.topic === `realtime:${topic}`)
      if (stale) await supabase.removeChannel(stale)
      if (cancelled) return
      const live = supabase.channel(topic, { config: { broadcast: { self: false }, presence: { key: me } } })
      channel = live
      live
        .on('presence', { event: 'sync' }, () => setOnline(new Set(Object.keys(live.presenceState()))))
        .on('broadcast', { event: ROOM_BROADCAST_EVENT }, ({ payload }) => {
          const update = payload as RoomBroadcast
          if (update?.room && typeof update.room.version === 'number') accept(update.room, update.serverNow)
        })
        .subscribe((channelStatus) => {
          if (cancelled) return
          if (channelStatus === 'SUBSCRIBED') {
            setStatus('connected')
            setConnection((count) => count + 1)
          } else if (channelStatus === 'CHANNEL_ERROR' || channelStatus === 'TIMED_OUT') {
            setStatus('error')
          }
        })
    }

    // Deferred so StrictMode's mount/unmount/mount opens one channel only.
    const timer = window.setTimeout(() => void connect(), 0)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      if (channel) void supabase.removeChannel(channel)
    }
  }, [code, me, accept])

  useEffect(() => {
    if (connection === 0) return
    const channel = supabase.getChannels().find((existing) => existing.topic === `realtime:${ROOM_CHANNEL_PREFIX}${code}`)
    if (!channel) return
    if (joined) void channel.track({ id: me })
    else void channel.untrack()
    // After a reconnect, catch up on anything broadcast while we were gone.
    if (joined && connection > 1) void send({ action: 'sync', code }, { quiet: true })
  }, [connection, joined, code, me, send])

  // Rename after joining.
  const myName = room?.players.find((player) => player.id === me)?.name
  useEffect(() => {
    if (!joined || myName === undefined || myName === name) return
    const timer = window.setTimeout(() => void send({ action: 'rename', code, name }), 300)
    return () => window.clearTimeout(timer)
  }, [joined, myName, name, code, send])

  // Tell the others when this tab goes away, and come back when it returns.
  useEffect(() => {
    if (!joined) return
    const away = () => sendAway(code)
    const back = (event: PageTransitionEvent) => {
      if (event.persisted) void send({ action: 'sync', code }, { quiet: true })
    }
    window.addEventListener('pagehide', away)
    window.addEventListener('pageshow', back)
    return () => {
      window.removeEventListener('pagehide', away)
      window.removeEventListener('pageshow', back)
    }
  }, [joined, code, send])

  const game = room?.game ?? null
  const seatedInGame = !!game && game.seats.includes(me)

  // Fetch the own card once per round, and once more when someone has put theirs back.
  const handIsCurrent = !!game && hand?.round === game.round && hand.skips === (game.skippers?.length ?? 0)
  useEffect(() => {
    if (!joined || !game || (game.phase !== 'playing' && game.phase !== 'reacting') || !seatedInGame) return
    const key = `${game.round}:${game.skippers?.length ?? 0}`
    if (handIsCurrent || handKeyRef.current === key) return
    handKeyRef.current = key
    void send({ action: 'sync', code }, { quiet: true })
  }, [joined, game, seatedInGame, handIsCurrent, code, send])

  // The server has no clock of its own: when a timer runs out, one client asks it to move on.
  const deadline = game?.phase === 'reveal' ? game.revealEndsAt : game && game.phase !== 'finished' ? game.turnEndsAt : null
  const tickSlot = useMemo(() => {
    if (!game || !room) return 0
    const watchers = [...game.seats, ...room.players.map((player) => player.id).filter((id) => !game.seats.includes(id))]
      .filter((id) => online.has(id) || id === me)
    return Math.max(0, watchers.indexOf(me))
  }, [game, room, online, me])
  useEffect(() => {
    if (!joined || deadline === null) return
    const delay = deadline - (Date.now() + clockOffset) + TICK_GRACE_MS + tickSlot * TICK_STAGGER_MS
    const timer = window.setTimeout(() => void send({ action: 'sync', code }, { quiet: true }), Math.max(0, delay))
    return () => window.clearTimeout(timer)
  }, [joined, deadline, tickSlot, clockOffset, code, send])

  const run = useCallback(async (action: GameCall['action'], call: GameCall) => {
    setBusy(action)
    try {
      return await send(call)
    } finally {
      setBusy(null)
    }
  }, [send])

  const pick = useCallback((stat: StatKey) => {
    if (!game || game.phase !== 'playing' || game.activeId !== me || busy === 'pick') return
    void run('pick', { action: 'pick', code, stat, round: game.round })
  }, [game, me, busy, run, code])

  const playSpecial = useCallback((special: SpecialId, stat?: StatKey) => {
    if (!game || busy === 'special') return
    void run('special', { action: 'special', code, special, stat, round: game.round })
  }, [game, busy, run, code])

  const pass = useCallback(() => {
    if (!game || game.phase !== 'reacting' || busy === 'pass') return
    void run('pass', { action: 'pass', code, round: game.round })
  }, [game, busy, run, code])

  const startGame = useCallback(() => run('start', { action: 'start', code, specials: true, match: true }), [run, code])
  const setRules = useCallback((rules: MatchRules) => run('rules', { action: 'rules', code, rules }), [run, code])
  const chooseAugment = useCallback((augment: AugmentId, stat?: StatKey) => {
    if (!game?.match || game.phase !== 'augment' || busy === 'augment') return
    void run('augment', { action: 'augment', code, augment, stat, game: game.match.number })
  }, [game, busy, run, code])
  const skip = useCallback(() => {
    if (!game || game.phase !== 'playing' || busy === 'skip') return
    void run('skip', { action: 'skip', code, round: game.round })
  }, [game, busy, run, code])
  const rematch = useCallback(() => run('rematch', { action: 'rematch', code }), [run, code])
  const leave = useCallback(async () => {
    await callGame({ action: 'leave', code }).catch(() => undefined)
  }, [code])

  const members: RoomMember[] = (room?.players ?? [])
    .filter((player) => !player.left)
    .sort((a, b) => a.joinedAt - b.joinedAt)
    .map((player) => ({
      ...player,
      online: online.has(player.id) || (player.id === me && joined),
      host: player.id === room?.hostId,
    }))
  const host = members.find((member) => member.host) ?? null
  const isHost = !!room && room.hostId === me

  return {
    me,
    isHost,
    status,
    room,
    game,
    hand: game && hand?.round === game.round ? hand.card : null,
    /** Röntgenblick: the others' cards by player id, if this round shows them. */
    seen: handIsCurrent && hand ? hand.seen : null,
    /** Seitenschläfer: the own card may be put back. */
    canSkip: !!game && game.phase === 'playing' && hand?.round === game.round && hand.canSkip,
    /** The own answer to an announced value; the others see it once everyone has decided. */
    reaction: game?.phase === 'reacting' && hand?.round === game.round ? hand.reaction : null,
    members,
    seated: members.slice(0, MAX_PLAYERS),
    waiting: members.slice(MAX_PLAYERS),
    host,
    hostOnline: isHost || !!host?.online,
    roomMissing: missing,
    loadError,
    clockOffset,
    starting: busy === 'start',
    picking: busy === 'pick',
    /** A Special Action or a pass is on its way. */
    reacting: busy === 'special' || busy === 'pass',
    rematching: busy === 'rematch',
    settingRules: busy === 'rules',
    choosing: busy === 'augment',
    skipping: busy === 'skip',
    startGame,
    setRules,
    chooseAugment,
    skip,
    pick,
    playSpecial,
    pass,
    rematch,
    leave,
  }
}

export type Room = ReturnType<typeof useRoom>
