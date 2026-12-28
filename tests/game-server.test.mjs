import assert from 'node:assert/strict'
import { cardsForMatch } from '../src/lib/game-config.ts'
import { test } from 'node:test'
import {
  applyAction, catchUp, createRoom, dealHands, GameError, gameRewards, handFor, parseRequest, publicRoom, turnDeadline,
} from '../supabase/functions/game/logic.ts'
import { catalogueCard } from './helpers/cards.mjs'
import { conditionForModifierTotal } from '../src/lib/card-condition.ts'
import { buildDeck, cardsPerPlayer, standardDeck } from '../src/lib/deck.ts'
import { REVEAL_MS, TURN_MS } from '../src/lib/quartett-engine.ts'

const HOST = { id: '11111111-1111-4111-8111-111111111111', token: 'a'.repeat(64), hash: 'hash-host' }
const GUEST = { id: '22222222-2222-4222-8222-222222222222', token: 'b'.repeat(64), hash: 'hash-guest' }
// The twelve oldest common cards are the standard deck; newer or rarer ones only come in as own cards.
const standard = Array.from({ length: 12 }, (_, index) => catalogueCard(`std-${index}`, { value: 40 + index, day: index + 1 }))
const finds = Array.from({ length: 14 }, (_, index) => catalogueCard(`find-${index}`, { value: 60 + index, day: 40 + index, rarity: ['common', 'rare', 'epic', 'legendary'][index % 4] }))
const deck = [...finds, ...standard]
const motif = (card) => card.id.replace(/^\d-/, '')
const ids = (cards) => cards.map(motif).sort()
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

test('only the host starts; the public view hides piles and tokens', () => {
  const room = lobby()
  assert.throws(() => act(room, { action: 'start', code: 'MQ7K2', playerId: GUEST.id, token: GUEST.token }, { tokenHash: GUEST.hash, deck }), GameError)
  const game = started()
  const view = publicRoom(game)
  const text = JSON.stringify(view)
  assert.ok(!text.includes('piles') && !text.includes('tokenHash') && !text.includes(HOST.hash))
  assert.equal(view.game.counts[HOST.id] + view.game.counts[GUEST.id], 24)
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

test('every dealt card gets a condition whose modifiers match it', () => {
  let seed = 3
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const { game } = act(lobby(), { action: 'start', code: 'MQ7K2', playerId: HOST.id, token: HOST.token }, { tokenHash: HOST.hash, deck, random }).room
  const cards = Object.values(game.cards)
  assert.equal(cards.length, 24)
  assert.ok(new Set(cards.map((card) => JSON.stringify(card.stat_modifiers))).size > 1)
  for (const card of cards) {
    const total = Object.values(card.stat_modifiers).reduce((sum, value) => sum + value, 0)
    assert.equal(card.collectible_condition, conditionForModifierTotal(total))
  }
  assert.equal(standard[0].stat_modifiers, undefined, 'the catalogue card stays untouched')
})

test('three cards for the winner, two for a shared first place, one for everyone else who stayed', () => {
  const gameId = '33333333-3333-4333-8333-333333333333'
  const running = act(lobby(), { action: 'start', code: 'MQ7K2', playerId: HOST.id, token: HOST.token }, { tokenHash: HOST.hash, deck, gameId }).room
  assert.equal(running.game.id, gameId)
  assert.deepEqual(gameRewards(running), [], 'nothing before the end')
  const finished = { ...running, game: { ...running.game, phase: 'finished', ranking: [HOST.id, GUEST.id], tricks: { [HOST.id]: 5, [GUEST.id]: 2 } } }
  assert.deepEqual(gameRewards(finished), [[HOST, 3], [GUEST, 1]].map(([player, card_count]) => ({ game_id: gameId, player_id: player.id, token_hash: player.hash, card_count })))
  const tied = { ...finished, game: { ...finished.game, tricks: { [HOST.id]: 3, [GUEST.id]: 3 } } }
  assert.deepEqual(gameRewards(tied).map((row) => row.card_count), [2, 2])
  assert.deepEqual([cardsForMatch(['a', 'b'], 'a'), cardsForMatch(['a', 'b'], 'c')], [2, 1])
  const left = finished.players.map((player) => player.id === GUEST.id ? { ...player, left: true } : player)
  assert.deepEqual(gameRewards({ ...finished, players: left }).map((row) => row.player_id), [HOST.id])
  assert.throws(() => parseRequest({ action: 'reward', code: 'MQ7K2', playerId: HOST.id, token: HOST.token, gameId: 'x' }), GameError)
  const guest = { action: 'guest-reward', code: 'MQ7K2', playerId: HOST.id, token: HOST.token, gameId: HOST.id }
  assert.deepEqual(parseRequest(guest), guest)
})

test('the standard deck is the twelve oldest common cards, whatever is found later', () => {
  assert.deepEqual(ids(standardDeck(deck)), ids(standard))
  assert.deepEqual(ids(standardDeck([...deck].reverse())), ids(standard))
  assert.ok(standardDeck(finds).every((card) => card.rarity !== 'legendary'), 'a tiny catalogue is filled up, but never with legendary cards')
})

test('own cards replace the weakest standard cards', () => {
  const { own, standard: rest } = buildDeck([finds[0], finds[3], finds[0], standard[5]], standard)
  assert.deepEqual(own.map((card) => card.id), ['find-3', 'find-0'], 'strongest first, no doubles, no standard card twice')
  assert.equal(rest.length, 10)
  assert.ok(!ids(rest).includes('std-0') && !ids(rest).includes('std-1'))
  assert.deepEqual([2, 3, 4].map(cardsPerPlayer), [12, 8, 6])
})

test('dealing: guests get the standard deck, own cards join it and keep their condition', () => {
  const seats = ['a', 'b', 'c', 'd']
  const mine = finds.slice(0, 3).map((card) => ({ ...card, collectible_condition: 'mint', stat_modifiers: { witterung: 5, flecken: 5, ambiente: 5, komfort: 5, charakter: 5 } }))
  for (const players of [2, 3, 4]) {
    const hands = dealHands(seats.slice(0, players), deck, { a: mine }, Math.random)
    const count = 24 / players
    assert.deepEqual(ids(hands.a), ids([...mine, ...standard.slice(-(count - 3))]))
    assert.deepEqual(ids(hands.b), ids(standard.slice(-count)))
    assert.equal(new Set(Object.values(hands).flat().map((card) => card.id)).size, 24)
    assert.ok(hands.a.filter((card) => motif(card).startsWith('find')).every((card) => card.collectible_condition === 'mint'))
    assert.ok(Object.values(hands).flat().every((card) => card.stat_modifiers))
  }
  const full = dealHands(['a', 'b'], deck, { a: finds.slice(0, 12) }, Math.random)
  assert.deepEqual(ids(full.a), ids(finds.slice(0, 12)))
})

test('the account behind a seat is never public, and signing out drops the own cards', () => {
  const userId = '44444444-4444-4444-8444-444444444444'
  const room = createRoom('MQ7K2', { id: HOST.id, name: 'Ana', tokenHash: HOST.hash, userId }, 0)
  assert.ok(!JSON.stringify(publicRoom(room)).includes(userId))
  const back = act(room, { action: 'join', code: 'MQ7K2', playerId: HOST.id, token: HOST.token, name: 'Ana' }, { tokenHash: HOST.hash, userId: null }).room
  assert.equal(back.players[0].userId, null)
})

test('the removed actions are gone', () => {
  const base = { code: 'MQ7K2', playerId: HOST.id, token: HOST.token }
  for (const action of ['settings', 'lineup', 'lay']) assert.throws(() => parseRequest({ ...base, action }), GameError)
})

test('the host picks the target in the lobby; it applies to the game and stays for the rematch', () => {
  const base = { code: 'MQ7K2', playerId: HOST.id, token: HOST.token }
  assert.equal(parseRequest({ ...base, action: 'target', targetTricks: 24 }).targetTricks, 24)
  for (const targetTricks of [7, '8', undefined]) assert.throws(() => parseRequest({ ...base, action: 'target', targetTricks }), GameError)

  let room = lobby()
  assert.equal(publicRoom(room).targetTricks, 16)
  assert.throws(() => act(room, { ...base, playerId: GUEST.id, token: GUEST.token, action: 'target', targetTricks: 8 }, { tokenHash: GUEST.hash }), GameError)
  room = act(room, { ...base, action: 'target', targetTricks: 8 }, { tokenHash: HOST.hash }).room
  assert.equal(publicRoom(room).targetTricks, 8)
  room = act(room, { ...base, action: 'start' }, { tokenHash: HOST.hash, deck }).room
  assert.equal(publicRoom(room).game.targetTricks, 8)
  assert.throws(() => act(room, { ...base, action: 'target', targetTricks: 24 }, { tokenHash: HOST.hash }), GameError)
  const finished = { ...room, game: { ...room.game, phase: 'finished' } }
  assert.equal(act(finished, { ...base, action: 'rematch' }, { tokenHash: HOST.hash }).room.targetTricks, 8)
})
