import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  applyAction, catchUp, createRoom, dealHands, GameError, gameRewards, handFor, parseRequest, privateView, publicRoom, turnDeadline,
} from '../supabase/functions/game/logic.ts'
import { conditionForModifierTotal } from '../src/lib/card-condition.ts'
import { DEMO_CARDS } from '../src/lib/demo-cards.ts'
import { LAY_MS, REVEAL_MS, TURN_MS } from '../src/lib/quartett-engine.ts'

const HOST = { id: '11111111-1111-4111-8111-111111111111', token: 'a'.repeat(64), hash: 'hash-host' }
const GUEST = { id: '22222222-2222-4222-8222-222222222222', token: 'b'.repeat(64), hash: 'hash-guest' }
// Eight distinct cards, like a small approved catalogue. One is legendary, so random decks hold seven.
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
  assert.equal(view.game.counts[HOST.id] + view.game.counts[GUEST.id], 14)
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
  assert.equal(cards.length, 14)
  assert.ok(new Set(cards.map((card) => JSON.stringify(card.stat_modifiers))).size > 1)
  for (const card of cards) {
    const total = Object.values(card.stat_modifiers).reduce((sum, value) => sum + value, 0)
    assert.equal(card.collectible_condition, conditionForModifierTotal(total))
  }
  assert.equal(deck[0].stat_modifiers, undefined, 'the catalogue card stays untouched')
})

test('hand mode over the wire: nobody sees what the others hold or laid', () => {
  const call = (who, rest) => [{ code: 'MQ7K2', playerId: who.id, token: who.token, ...rest }, { tokenHash: who.hash }]
  let room = act(lobby(), ...call(HOST, { action: 'settings', settings: { mode: 'hand' } })).room
  room = applyAction(room, call(HOST, { action: 'start' })[0], { now: 1_000, random: noShuffle, tokenHash: HOST.hash, deck }).room
  const active = room.game.activeId === HOST.id ? HOST : GUEST
  const other = active === HOST ? GUEST : HOST
  assert.equal(privateView(room, active.id).handCards.length, 3)
  assert.equal(privateView(room, active.id).hand, undefined)

  room = act(room, ...call(active, { action: 'pick', stat: 'komfort', round: 1 })).room
  assert.equal(publicRoom(room).game.phase, 'laying')
  assert.equal(publicRoom(room).game.handMode.stat, 'komfort')
  const secret = privateView(room, active.id).handCards[1].id
  assert.throws(() => act(room, ...call(other, { action: 'lay', cardId: secret, round: 1 })), GameError)
  room = act(room, ...call(active, { action: 'lay', cardId: secret, round: 1 })).room
  assert.deepEqual(publicRoom(room).game.handMode.laid, [active.id])
  assert.ok(!JSON.stringify(publicRoom(room)).includes(secret))
  assert.equal(privateView(room, active.id).laidCardId, secret)
  assert.equal(privateView(room, other.id).laidCardId, null)
  assert.equal(act(room, ...call(active, { action: 'lay', cardId: secret, round: 1 })).changed, false)

  // The other one is away: their card is laid for them after the short wait.
  const away = room.players.map((player) => player.id === other.id ? { ...player, away: true } : player)
  assert.equal(turnDeadline(room.game, room.players), 1_000 + LAY_MS)
  assert.equal(turnDeadline(room.game, away), 1_000 + 2_500)
  assert.equal(catchUp(room.game, away, 1_000 + 2_500).phase, 'reveal')
  assert.throws(() => parseRequest({ action: 'lay', code: 'MQ7K2', playerId: HOST.id, token: HOST.token, cardId: 'a b', round: 1 }), GameError)
})

test('rewards: 100 for the winner, 50 for losing, 75 for a shared win, nothing for leaving', () => {
  const gameId = '33333333-3333-4333-8333-333333333333'
  const started = act(lobby(), { action: 'start', code: 'MQ7K2', playerId: HOST.id, token: HOST.token }, { tokenHash: HOST.hash, deck, gameId }).room
  assert.equal(started.game.id, gameId)
  assert.deepEqual(gameRewards(started), [], 'nothing before the end')
  const piles = (host, guest) => ({ [HOST.id]: started.game.piles[HOST.id].slice(0, host), [GUEST.id]: started.game.piles[GUEST.id].slice(0, guest) })
  const finished = (host, guest, players = started.players) => ({ ...started, players, game: { ...started.game, phase: 'finished', ranking: [HOST.id, GUEST.id], piles: piles(host, guest) } })
  const amounts = (room) => Object.fromEntries(gameRewards(room).map((row) => [row.player_id, row.amount]))
  assert.deepEqual(amounts(finished(3, 1)), { [HOST.id]: 100, [GUEST.id]: 50 })
  assert.deepEqual(amounts(finished(2, 2)), { [HOST.id]: 75, [GUEST.id]: 75 })
  assert.deepEqual(amounts(finished(3, 1, started.players.map((player) => player.id === GUEST.id ? { ...player, left: true } : player))), { [HOST.id]: 100 })
  assert.equal(gameRewards(finished(3, 1))[0].token_hash, HOST.hash)
  assert.deepEqual(gameRewards({ ...finished(3, 1), game: { ...finished(3, 1).game, id: undefined } }), [], 'games from before the update')
  assert.throws(() => parseRequest({ action: 'reward', code: 'MQ7K2', playerId: HOST.id, token: HOST.token, gameId: 'x' }), GameError)
})

const motif = (card) => (card.id ?? card).replace(/^\d-/, '')
const strong = (card, value) => ({ ...card, stats: Object.fromEntries(Object.keys(card.stats).map((key) => [key, value])), stat_modifiers: undefined })
const RARITIES = [...Array(16).fill('common'), ...Array(6).fill('rare'), ...Array(5).fill('epic'), 'legendary', 'legendary']
const catalogue = RARITIES.map((rarity, index) => ({ ...strong(DEMO_CARDS[0], 40 + index), id: `card-${index}`, rarity }))

test('random decks: no repeats, never legendary, very rarely epic', () => {
  let seed = 11
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  let epic = 0
  let total = 0
  for (let run = 0; run < 1500; run += 1) {
    const seats = ['a', 'b', 'c', 'd'].slice(0, 2 + run % 3)
    // An incomplete deck does not count: a plays with the random deck as well.
    const hands = dealHands(seats, catalogue, { a: catalogue.slice(16, 27) }, {}, 'classic', random)
    for (const id of seats) {
      assert.equal(hands[id].length, 24 / seats.length)
      assert.equal(new Set(hands[id].map(motif)).size, 24 / seats.length)
      assert.ok(hands[id].every((card) => card.rarity !== 'legendary' && card.stat_modifiers))
      epic += hands[id].filter((card) => card.rarity === 'epic').length
      total += hands[id].length
    }
    assert.equal(new Set(Object.values(hands).flat().map((card) => card.id)).size, 24)
  }
  assert.ok(epic > 0 && epic / total < 0.02, `epic share ${epic / total}`)
})

test('complete decks play in full, with more players the strongest or the chosen cards', () => {
  const deck12 = catalogue.slice(16, 28)
  const ids = (cards) => cards.map(motif).sort()
  const deal = (seats, lineups = {}, mode = 'classic', decks = { a: deck12 }) => dealHands(seats, catalogue, decks, lineups, mode, Math.random)
  assert.deepEqual(ids(deal(['a', 'b']).a), ids(deck12))
  assert.deepEqual(ids(deal(['a', 'b', 'c']).a), ids(deck12.slice(4)))
  assert.deepEqual(ids(deal(['a', 'b', 'c', 'd']).a), ids(deck12.slice(6)))
  const chosen = deck12.slice(0, 6).map((card) => card.id)
  assert.deepEqual(ids(deal(['a', 'b', 'c', 'd'], { a: chosen }).a), ids(deck12.slice(0, 6)))
  // One player fewer than when choosing: the strongest of the rest join. Foreign ids are ignored.
  assert.deepEqual(ids(deal(['a', 'b', 'c'], { a: [...chosen, 'card-0'] }).a), ids([...deck12.slice(0, 6), ...deck12.slice(10)]))
  assert.equal(deal(['a', 'b', 'c'], {}, 'quick', { a: deck12.slice(0, 8), b: deck12.slice(0, 8) }).b.length, 5)
})

test('the lineup is saved per player and mode, and neither it nor the account is public', () => {
  const userId = '44444444-4444-4444-8444-444444444444'
  const THIRD = { id: '33333333-3333-4333-8333-333333333333', token: 'c'.repeat(64), hash: 'hash-third' }
  let room = createRoom('MQ7K2', { id: HOST.id, name: 'Ana', tokenHash: HOST.hash, userId }, 0)
  for (const player of [GUEST, THIRD]) room = act(room, { action: 'join', code: 'MQ7K2', playerId: player.id, token: player.token, name: 'Ben' }, { tokenHash: player.hash }).room
  assert.equal(room.players[1].userId, null)
  const cardIds = catalogue.slice(16, 24).map((card) => card.id)
  const call = { action: 'lineup', code: 'MQ7K2', playerId: HOST.id, token: HOST.token, mode: 'hand', cardIds }
  for (const bad of [{ mode: 'toString' }, { cardIds: [cardIds[0], cardIds[0]] }, { cardIds: Array(13).fill(0).map((_, i) => `c${i}`) }, { cardIds: ['<b>'] }]) assert.throws(() => parseRequest({ ...call, ...bad }), GameError)
  room = act(room, parseRequest(call), { tokenHash: HOST.hash }).room
  assert.deepEqual(privateView(room, HOST.id).lineup, { mode: 'hand', cardIds })
  assert.equal(privateView(room, GUEST.id).lineup, null)
  assert.ok(!JSON.stringify(publicRoom(room)).includes(cardIds[0]))
  for (const mode of ['classic', 'sprint', 'hand']) {
    const { room: running } = act({ ...room, settings: { mode } }, { action: 'start', code: 'MQ7K2', playerId: HOST.id, token: HOST.token }, { tokenHash: HOST.hash, deck: catalogue, playerDecks: { [HOST.id]: catalogue.slice(16, 28) } })
    const expected = mode === 'hand' ? cardIds : catalogue.slice(20, 28).map((card) => card.id)
    assert.deepEqual(running.game.piles[HOST.id].map(motif).sort(), [...expected].sort())
    assert.equal(running.game.piles[GUEST.id].length, 8)
    assert.ok(!JSON.stringify(publicRoom(running)).includes(userId))
    assert.throws(() => act(running, parseRequest(call), { tokenHash: HOST.hash }), GameError)
  }
  const back = act(room, { action: 'join', code: 'MQ7K2', playerId: HOST.id, token: HOST.token, name: 'Ana' }, { tokenHash: HOST.hash, userId: null }).room
  assert.equal(back.players[0].userId, null, 'signing out drops the own deck')
})
