import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  applyAction, catchUp, createRoom, GameError, handFor, parseRequest, publicRoom, turnDeadline,
} from '../supabase/functions/game/logic.ts'
import { DEMO_CARDS } from '../src/lib/demo-cards.ts'
import { REVEAL_MS, TURN_MS } from '../src/lib/quartett-engine.ts'

const HOST = { id: '11111111-1111-4111-8111-111111111111', token: 'a'.repeat(64), hash: 'hash-host' }
const GUEST = { id: '22222222-2222-4222-8222-222222222222', token: 'b'.repeat(64), hash: 'hash-guest' }
// Eight distinct cards, like a small approved catalogue.
const deck = Array.from({ length: 8 }, (_, index) => ({ ...DEMO_CARDS[index % DEMO_CARDS.length], id: `card-${index}` }))
const noShuffle = () => 0.999999

function act(room, request, context) {
  return applyAction(room, request, { now: 1_000, random: noShuffle, ...context })
}

function lobby() {
  let room = createRoom('MQ7K2', { id: HOST.id, name: 'Ana', tokenHash: HOST.hash }, 0)
  room = act(room, { action: 'join', code: 'MQ7K2', playerId: GUEST.id, token: GUEST.token, name: 'Ben' }, { tokenHash: GUEST.hash }).room
  return room
}

function started() {
  return act(lobby(), { action: 'start', code: 'MQ7K2', playerId: HOST.id, token: HOST.token }, { tokenHash: HOST.hash, deck }).room
}

test('requests are validated before anything else happens', () => {
  assert.throws(() => parseRequest({ action: 'join', code: 'mq7k2', playerId: HOST.id, token: HOST.token, name: 'x' }), GameError)
  assert.throws(() => parseRequest({ action: 'pick', code: 'MQ7K2', playerId: HOST.id, token: HOST.token, stat: 'gewicht', round: 1 }), GameError)
  assert.throws(() => parseRequest({ action: 'join', code: 'MQ7K2', playerId: 'nope', token: HOST.token, name: 'x' }), GameError)
  assert.throws(() => parseRequest({ action: 'join', code: 'MQ7K2', playerId: HOST.id, token: HOST.token, name: '   ' }), GameError)
  assert.equal(parseRequest({ action: 'join', code: 'MQ7K2', playerId: HOST.id, token: HOST.token, name: '  Ana \n Bo ' }).name, 'Ana Bo')
})

test('a seat can only be used with its own token', () => {
  const room = lobby()
  assert.throws(
    () => act(room, { action: 'sync', code: 'MQ7K2', playerId: GUEST.id, token: HOST.token }, { tokenHash: HOST.hash }),
    (error) => error instanceof GameError && error.status === 403,
  )
  assert.throws(
    () => act(room, { action: 'sync', code: 'MQ7K2', playerId: '33333333-3333-4333-8333-333333333333', token: HOST.token }, { tokenHash: 'x' }),
    (error) => error instanceof GameError && error.status === 403,
  )
})

test('only the host changes settings and starts; the public view hides piles and tokens', () => {
  const room = lobby()
  assert.throws(() => act(room, { action: 'settings', code: 'MQ7K2', playerId: GUEST.id, token: GUEST.token, settings: { mode: 'sprint' } }, { tokenHash: GUEST.hash }), GameError)
  assert.throws(() => act(room, { action: 'start', code: 'MQ7K2', playerId: GUEST.id, token: GUEST.token }, { tokenHash: GUEST.hash, deck }), GameError)
  const game = started()
  const view = publicRoom(game)
  const text = JSON.stringify(view)
  assert.ok(!text.includes('piles') && !text.includes('tokenHash') && !text.includes(HOST.hash))
  assert.equal(view.game.counts[HOST.id] + view.game.counts[GUEST.id], 8)
  assert.ok(handFor(game, game.game.activeId))
  assert.equal(handFor(game, '33333333-3333-4333-8333-333333333333'), undefined)
})

test('picks are only accepted from the active player, and a late pick is ignored', () => {
  const room = started()
  const active = room.game.activeId === HOST.id ? HOST : GUEST
  const other = active === HOST ? GUEST : HOST
  assert.throws(() => act(room, { action: 'pick', code: 'MQ7K2', playerId: other.id, token: other.token, stat: 'komfort', round: 1 }, { tokenHash: other.hash }), GameError)
  const picked = act(room, { action: 'pick', code: 'MQ7K2', playerId: active.id, token: active.token, stat: 'komfort', round: 1 }, { tokenHash: active.hash })
  assert.equal(picked.changed, true)
  assert.equal(picked.room.game.phase, 'reveal')
  const again = act(picked.room, { action: 'pick', code: 'MQ7K2', playerId: active.id, token: active.token, stat: 'komfort', round: 1 }, { tokenHash: active.hash })
  assert.equal(again.changed, false)
})

test('timers are applied on the next request: reveal ends and expired turns are auto-played', () => {
  const room = started()
  const afterTurn = catchUp(room.game, room.players, 1_000 + TURN_MS)
  assert.equal(afterTurn.phase, 'reveal')
  assert.equal(afterTurn.lastTrick.autoPicked, true)
  const afterReveal = catchUp(room.game, room.players, 1_000 + TURN_MS + REVEAL_MS)
  assert.equal(afterReveal.phase, 'playing')
  assert.equal(afterReveal.round, 2)
})

test('an away player gets only a short turn', () => {
  const room = started()
  const away = room.players.map((player) => player.id === room.game.activeId ? { ...player, away: true } : player)
  assert.equal(turnDeadline(room.game, away), 1_000 + 2_500)
  const view = publicRoom({ ...room, players: away })
  assert.equal(view.game.turnEndsAt, 1_000 + 2_500)
})

test('leaving hands the host role on, rematch drops players who left', () => {
  const room = lobby()
  const left = act(room, { action: 'leave', code: 'MQ7K2', playerId: HOST.id, token: HOST.token }, { tokenHash: HOST.hash })
  assert.equal(left.room.hostId, GUEST.id)
  assert.equal(left.room.players.length, 1)

  const game = started()
  const midGame = act(game, { action: 'leave', code: 'MQ7K2', playerId: GUEST.id, token: GUEST.token }, { tokenHash: GUEST.hash }).room
  assert.equal(midGame.players.find((player) => player.id === GUEST.id).left, true)
  const finished = { ...midGame, game: { ...midGame.game, phase: 'finished', ranking: [HOST.id, GUEST.id] } }
  const rematch = act(finished, { action: 'rematch', code: 'MQ7K2', playerId: HOST.id, token: HOST.token }, { tokenHash: HOST.hash }).room
  assert.equal(rematch.game, null)
  assert.deepEqual(rematch.players.map((player) => player.id), [HOST.id])
})

test('the last player leaving deletes the room', () => {
  const room = createRoom('MQ7K2', { id: HOST.id, name: 'Ana', tokenHash: HOST.hash }, 0)
  const result = act(room, { action: 'leave', code: 'MQ7K2', playerId: HOST.id, token: HOST.token }, { tokenHash: HOST.hash })
  assert.equal(result.deleted, true)
})
