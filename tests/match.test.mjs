import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AUGMENT_IDS, AUGMENT_MS, blanketReach, offerAugments, rulesFor, seededRandom, spreadPoints, valueBonus } from '../src/lib/augments.ts'
import { readRules } from '../src/lib/game-config.ts'
import { AWAY_AUGMENT_MS } from '../src/lib/game-protocol.ts'
import {
  advance, autoAugments, autoPlay, chooseAugment, createGame, gameRound, maySkip, playSpecial, playTrick, QuartettMoveError,
  seenCards, skipCard, STAT_KEYS, statValue, trickWinner, winners,
} from '../src/lib/quartett-engine.ts'
import { applyAction, catchUp, createRoom, GameError, gameRewards, parseRequest, privateView, publicGame, publicRoom, turnDeadline } from '../supabase/functions/game/logic.ts'
import { catalogueCard } from './helpers/cards.mjs'

let serial = 0
const cards = (...values) => values.map((value) => ({ id: `m${serial += 1}`, name: 'Matratze', rarity: 'common', stats: Object.fromEntries(STAT_KEYS.map((key) => [key, value])) }))
const game = (hands, options = {}) => createGame(Object.keys(hands).map((id) => ({ id, name: id })), [], {
  hands, specials: true, match: true, targetTricks: 16, startingPlayerId: 'a', random: seededRandom('test'), ...options,
})
const own = (state, augments) => ({ ...state, match: { ...state.match, augments: { ...state.match.augments, ...Object.fromEntries(Object.entries(augments).map(([id, list]) => [id, list.map((entry) => typeof entry === 'string' ? { id: entry } : entry)])) } } })
const give = (state, ready) => ({ ...state, specials: { ...state.specials, ready: { ...state.specials.ready, ...ready } } })
const settle = (state) => state.phase === 'reacting' ? autoPlay(state) : state
const total = (card) => STAT_KEYS.reduce((sum, key) => sum + statValue(card, key), 0)
/** Ends the running game in favour of one player. */
const finishGame = (state, winner, options) => advance({ ...state, phase: 'reveal', tricks: { ...state.tricks, [winner]: 16 } }, options)
const many = (id, count) => Array.from({ length: count }, () => id)

test('best of seven: an augment after every game, four wins decide the match', () => {
  let state = game({ a: cards(50, 50, 50), b: cards(40, 40, 40) })
  for (let number = 1; number <= 3; number += 1) {
    const round = state.round
    state = finishGame(state, 'a', { now: 1_000 })
    assert.equal(state.phase, 'augment')
    assert.equal(state.turnEndsAt, 1_000 + AUGMENT_MS)
    assert.equal(new Set(state.match.offers.a).size, 3)
    state = chooseAugment(state, 'a', state.match.offers.a[0], { stat: 'komfort', now: 2_000 })
    assert.equal(state.phase, 'augment', 'b still has to choose')
    assert.throws(() => chooseAugment(state, 'a', 'bugs'), QuartettMoveError)
    state = chooseAugment(state, 'b', state.match.offers.b[1], { stat: 'komfort', now: 3_000 })
    assert.deepEqual([state.phase, state.match.number, state.activeId], ['playing', number + 1, 'b'])
    assert.equal(state.round, round + 1, 'rounds go on counting')
    assert.deepEqual([state.piles.a.length, state.piles.b.length, state.tricks.a], [3, 3, 0])
  }
  assert.deepEqual([state.match.augments.a.length, state.match.augments.b.length], [3, 3])
  state = finishGame(state, 'a')
  assert.equal(state.phase, 'finished')
  assert.deepEqual([winners(state), state.match.wins, state.match.tricks.a], [['a'], { a: 4, b: 0 }, 64])
})

test('with more players the match ends after seven games; then all tricks decide between equal wins', () => {
  let state = game({ a: cards(50, 50), b: cards(40, 40), c: cards(30, 30) })
  for (const winner of ['a', 'b', 'c', 'a', 'b', 'c']) state = autoAugments(finishGame(state, winner))
  assert.equal(state.match.number, 7)
  state = finishGame({ ...state, match: { ...state.match, wins: { a: 2, b: 2, c: 1 }, tricks: { a: 40, b: 41, c: 39 } } }, 'c')
  assert.equal(state.phase, 'finished')
  assert.deepEqual([winners(state), state.ranking], [['c'], ['c', 'b', 'a']])
})

test('only offered augments can be picked, and Stammplatz needs a value', () => {
  const state = finishGame(game({ a: cards(50, 50), b: cards(40, 40) }), 'a')
  const offers = { ...state, match: { ...state.match, offers: { ...state.match.offers, a: ['favorite', 'bugs', 'fresh'] } } }
  assert.throws(() => chooseAugment(offers, 'a', 'xray'), QuartettMoveError)
  assert.throws(() => chooseAugment(offers, 'a', 'favorite'), QuartettMoveError)
  assert.deepEqual(chooseAugment(offers, 'a', 'favorite', { stat: 'komfort' }).match.augments.a, [{ id: 'favorite', stat: 'komfort' }])
})

test('values: Stammplatz adds up per stat, Letztes Laken with three cards or fewer', () => {
  const picked = [{ id: 'favorite', stat: 'komfort' }, { id: 'favorite', stat: 'komfort' }, { id: 'favorite', stat: 'flecken' }, { id: 'lastsheet' }]
  assert.deepEqual([valueBonus(picked, 'komfort', 4), valueBonus(picked, 'flecken', 4), valueBonus(picked, 'ambiente', 3)], [10, 5, 15])
  const state = own(game({ a: cards(40, 40, 40, 40), b: cards(48, 48, 48, 48) }), { a: [{ id: 'favorite', stat: 'komfort' }, { id: 'favorite', stat: 'komfort' }] })
  assert.equal(playTrick(state, 'a', 'komfort').lastTrick.winnerId, 'a')
  assert.equal(playTrick(state, 'a', 'flecken').lastTrick.winnerId, 'b')
  assert.equal(autoPlay(state).lastTrick.stat, 'komfort', 'an automatic turn knows the own augments')
  assert.equal(playTrick(own(game({ a: cards(40, 40, 40), b: cards(48, 48, 48) }), { a: ['lastsheet'] }), 'a', 'komfort').lastTrick.plays[0].value, 55)
})

test('Neu bezogen and Bettwanzen change won cards until the next game', () => {
  const start = own(game({ a: cards(50, 50, 50), b: cards(40, 40, 40) }), { a: ['fresh', 'fresh'], b: ['bugs'] })
  const [mine, taken] = [start.piles.a[0], start.piles.b[0]]
  const state = playTrick(start, 'a', 'komfort')
  assert.equal(total(state.cards[taken]), 200 - 10 + 20)
  assert.equal(total(state.cards[mine]), 250, 'the own card stays as it was')
  assert.deepEqual(state.lastTrick.augments, [{ playerId: 'b', augment: 'bugs' }, { playerId: 'a', augment: 'fresh' }])
  const next = autoAugments(finishGame(state, 'a'))
  assert.equal(total(next.cards[taken]), 200)
  assert.ok(next.piles.b.includes(taken), 'everyone gets their own cards back')
})

test('Bettwanzen never push a value below zero', () => {
  const values = spreadPoints({ witterung: 1, flecken: 0, ambiente: 2, komfort: 0, charakter: 0 }, -10, seededRandom('x'))
  assert.deepEqual(Object.values(values), [0, 0, 0, 0, 0])
})

test('Memory-Schaum: a saved card gets better on the played value', () => {
  const start = give(own(game({ a: cards(10, 20, 30), b: cards(90, 90, 90) }), { a: ['memory', 'memory'] }), { a: ['shield'] })
  const saved = start.piles.a[0]
  const state = playTrick(playSpecial(start, 'a', 'shield'), 'a', 'komfort')
  assert.deepEqual([statValue(state.cards[saved], 'komfort'), statValue(state.cards[saved], 'flecken')], [30, 10])
  assert.equal(state.piles.a.at(-1), saved)
})

test('Decke klauen: whoever is close enough behind still wins, also when the lowest value counts', () => {
  const plays = (...values) => values.map((value, index) => ({ playerId: 'abc'[index], cardId: '', value }))
  const reach = (owners) => (id) => owners[id] ?? 0
  assert.equal(trickWinner(plays(50, 47), false, reach({ b: 3 })), 'b')
  assert.equal(trickWinner(plays(50, 46), false, reach({ b: 3 })), 'a')
  assert.equal(trickWinner(plays(50, 50), false, reach({ b: 3 })), 'b')
  assert.equal(trickWinner(plays(50, 47), false, reach({ a: 3, b: 3 })), 'a', 'the leader has one too')
  assert.equal(trickWinner(plays(50, 50), false, reach({ a: 3, b: 3 })), null)
  assert.equal(trickWinner(plays(47, 50), true, reach({ b: 3 })), 'b')
  assert.equal(trickWinner(plays(50, 48, 49), false, reach({ b: 3, c: 3 })), 'c')
  assert.deepEqual([0, 1, 2, 3].map((count) => blanketReach(many({ id: 'blanket' }, count))), [0, 1, 2, 3])
  const state = playTrick(own(game({ a: cards(50, 50), b: cards(49, 49) }), { b: ['blanket'] }), 'a', 'komfort')
  assert.deepEqual([state.lastTrick.winnerId, state.lastTrick.augments], ['b', [{ playerId: 'b', augment: 'blanket' }]])
})

test('Special Actions: easier to unlock, down to a limit, and more Sperrmüll', () => {
  const stack = (id, count) => rulesFor(many({ id }, count))
  assert.deepEqual([0, 1, 4, 6].map((count) => stack('lightweight', count).wideGap), [25, 20, 5, 5])
  assert.deepEqual([0, 1, 3, 6].map((count) => stack('blackfriday', count).shotGoal), [5, 4, 2, 2])
  assert.deepEqual(stack('junkplus', 1).junk, [30, 30, 20, 10])

  let state = own(game({ a: cards(60, 60, 60, 60, 60), b: cards(40, 40, 40, 40, 40) }), { b: ['lightweight', ...many('blackfriday', 3)] })
  for (let trick = 0; trick < 2; trick += 1) state = advance(settle(playTrick(state, state.activeId, 'komfort')))
  assert.deepEqual([state.specials.ready.b, state.specials.streaks.b.flip], [['shot'], 2])
})

test('every augment can come up again, except where it would change nothing', () => {
  const offers = (picked) => Array.from({ length: 200 }, (_, run) => offerAugments(picked, seededRandom(`${run}`)))
  assert.ok(offers(AUGMENT_IDS.map((id) => ({ id }))).every((offer) => new Set(offer).size === 3))
  assert.deepEqual(new Set(offers(AUGMENT_IDS.map((id) => ({ id }))).flat()), new Set(AUGMENT_IDS))
  const maxed = { lightweight: 4, blackfriday: 3, xray: 5, sidesleeper: 5 }
  const picked = Object.entries(maxed).flatMap(([id, count]) => many({ id }, count))
  assert.ok(offers(picked).flat().every((id) => !(id in maxed)))
})

test('Röntgenblick and Seitenschläfer: twenty percent each, always the same for one round', () => {
  const start = game({ a: cards(50, 60, 70), b: cards(40, 40, 40) })
  const hits = (augment, count, lucky) => Array.from({ length: 4_000 }, (_, round) => lucky({ ...own(start, { a: many(augment, count) }), round })).filter(Boolean).length / 4_000
  for (const [augment, lucky] of [['xray', (state) => seenCards(state, 'a')], ['sidesleeper', (state) => maySkip(state, 'a')]]) {
    assert.equal(hits(augment, 0, lucky), 0)
    assert.ok(Math.abs(hits(augment, 1, lucky) - 0.2) < 0.02)
    assert.ok(Math.abs(hits(augment, 3, lucky) - 0.6) < 0.03)
  }
  const sure = own(start, { a: [...many('xray', 10), ...many('sidesleeper', 10)], b: many('xray', 10) })
  assert.deepEqual(Object.keys(seenCards(sure, 'a')), ['b'])
  assert.deepEqual(Object.keys(seenCards(sure, 'b')), ['a'], 'also while somebody else is on turn')
  assert.deepEqual(Object.keys(seenCards(playTrick(give(sure, { b: ['flip'] }), 'a', 'komfort'), 'b')), ['a'], 'and while reacting')
  assert.equal(seenCards({ ...sure, piles: { ...sure.piles, b: [] } }, 'b'), null)
  const [first, second, third] = sure.piles.a
  const skipped = skipCard(sure, 'a')
  assert.deepEqual(skipped.piles.a, [second, third, first])
  assert.equal(maySkip(skipped, 'a'), false, 'once per round')
  const both = skipCard(own(skipped, { a: many('sidesleeper', 5), b: many('sidesleeper', 5) }), 'b')
  assert.deepEqual([both.skipped.playerIds, both.activeId, maySkip(both, 'b')], [['a', 'b'], 'a', false], 'also while somebody else is on turn')
  const announced = playTrick(give(own(start, { b: many('sidesleeper', 5) }), { b: ['flip'] }), 'a', 'komfort')
  assert.throws(() => skipCard(announced, 'b'), QuartettMoveError, 'too late once the value is announced')
})

test('random matches always end and never lose a card', () => {
  const random = seededRandom('matches')
  for (let run = 0; run < 150; run += 1) {
    const ids = ['a', 'b', 'c', 'd'].slice(0, 2 + run % 3)
    let state = game(Object.fromEntries(ids.map((id) => [id, cards(...Array.from({ length: 24 / ids.length }, () => Math.floor(random() * 90)))])), { random })
    for (let step = 0; state.phase !== 'finished'; step += 1) {
      assert.ok(step < 20_000, 'match never ends')
      if (state.phase === 'reveal') state = advance(state)
      else if (state.phase === 'augment') state = autoAugments(state)
      else state = maySkip(state, state.activeId) ? skipCard(state, state.activeId) : autoPlay(state)
      assert.equal(Object.values(state.piles).flat().length + state.pot.length, 24)
    }
    assert.ok(state.match.number <= 7)
    assert.ok(winners(state).length >= 1)
  }
})

test('the length of the match decides how many wins it takes', () => {
  for (const [bestOf, needed] of [[3, 2], [5, 3], [7, 4]]) {
    let state = game({ a: cards(50, 50), b: cards(40, 40) }, { bestOf })
    for (let win = 1; win < needed; win += 1) state = autoAugments(finishGame(state, 'a'))
    assert.equal(state.phase, 'playing')
    assert.equal(finishGame(state, 'a').phase, 'finished')
  }
  let state = game({ a: cards(50, 50), b: cards(40, 40), c: cards(30, 30) }, { bestOf: 3 })
  for (const winner of ['a', 'b']) state = autoAugments(finishGame(state, winner))
  assert.equal(finishGame(state, 'c').phase, 'finished', 'never more than three games')
})

test('round limit: most tricks win, even without cards; it starts over with every game', () => {
  let state = game({ a: cards(50, 50, 50, 50), b: cards(40, 60, 40, 40), c: cards(30, 30, 30, 30) }, { roundLimit: 3 })
  for (let trick = 0; trick < 3; trick += 1) {
    assert.equal(state.phase, 'playing')
    state = advance(settle(playTrick(state, state.activeId, 'komfort')))
  }
  assert.deepEqual([state.phase, state.match.lastWinner], ['augment', 'a'])
  state = autoAugments(state)
  assert.deepEqual([state.round, gameRound(state)], [4, 1])
  const last = { ...state, phase: 'reveal', round: 6, tricks: { a: 5, b: 4, c: 4 }, piles: { ...state.piles, a: [] }, pot: state.piles.a }
  assert.equal(advance(last).match.lastWinner, 'a')
  const draw = advance({ ...state, phase: 'reveal', round: 6, tricks: { a: 5, b: 5, c: 1 } })
  assert.equal(draw.match.lastWinner, null, 'same tricks and same cards')
})

test('an All In counts as two tricks for whoever wins it', () => {
  const start = give(game({ a: cards(50, 50, 50), b: cards(60, 60, 60) }), { a: ['allin'] })
  assert.deepEqual(playTrick(playSpecial(start, 'a', 'allin'), 'a', 'komfort').tricks, { a: 0, b: 2 })
  assert.deepEqual(playTrick(start, 'a', 'komfort').tricks, { a: 0, b: 1 })
})

test('gained points keep their source, and a trick shows its cards as they were compared', () => {
  const start = own(game({ a: cards(50, 50, 50), b: cards(40, 40, 40) }), { a: ['fresh'], b: ['bugs'] })
  const taken = start.piles.b[0]
  const state = playTrick(start, 'a', 'komfort')
  assert.deepEqual(Object.keys(state.cards[taken].game_bonuses).sort(), ['bugs', 'fresh'])
  const shown = publicGame(state, []).lastTrick.plays.find((play) => play.playerId === 'b').card
  assert.equal(total(shown), 200)
})

// ── Server ───────────────────────────────────────────────────────────

const HOST = { id: '11111111-1111-4111-8111-111111111111', token: 'a'.repeat(64), hash: 'hash-host' }
const GUEST = { id: '22222222-2222-4222-8222-222222222222', token: 'b'.repeat(64), hash: 'hash-guest' }
const deck = Array.from({ length: 12 }, (_, index) => catalogueCard(`card-${index}`))
const act = (room, player, request, now = 1_000) => applyAction(room,
  { code: 'MQ7K2', playerId: player.id, token: player.token, ...request }, { now, tokenHash: player.hash, deck, random: seededRandom('server'), gameId: HOST.id })
function room() {
  let next = createRoom('MQ7K2', { id: HOST.id, name: 'Ana', tokenHash: HOST.hash }, 0)
  next = act(next, GUEST, { action: 'join', name: 'Ben' }).room
  return act(next, HOST, { action: 'start', specials: true, match: true }).room
}
const atBreak = () => { const current = room(); return { ...current, game: finishGame(current.game, HOST.id, { now: 1_000 }) } }

test('server: picking augments starts the next game, late picks are ignored', () => {
  const base = { code: 'MQ7K2', playerId: HOST.id, token: HOST.token }
  assert.throws(() => parseRequest({ ...base, action: 'augment', augment: 'jackpot', game: 1 }), GameError)
  assert.deepEqual(parseRequest({ ...base, action: 'skip', round: 2 }), { ...base, action: 'skip', round: 2 })
  let current = atBreak()
  assert.deepEqual(gameRewards(current), [], 'cards only after the match')
  const pick = (player) => ({ action: 'augment', augment: current.game.match.offers[player.id].find((id) => id !== 'favorite'), game: 1 })
  assert.throws(() => act(current, HOST, { action: 'augment', augment: AUGMENT_IDS.find((id) => !current.game.match.offers[HOST.id].includes(id)), game: 1 }), GameError)
  const first = pick(HOST)
  current = act(current, HOST, first, 2_000).room
  assert.equal(act(current, HOST, first, 2_100).changed, false, 'a double tap is ignored')
  current = act(current, GUEST, pick(GUEST), 3_000).room
  assert.deepEqual([current.game.phase, current.game.match.number], ['playing', 2])
  assert.equal(act(current, GUEST, first, 3_100).changed, false)
})

test('server: time limits while choosing, and the same result whenever it is asked for', () => {
  const current = atBreak()
  assert.equal(catchUp(current.game, current.players, 1_000 + AUGMENT_MS - 1).phase, 'augment')
  const next = catchUp(current.game, current.players, 1_000 + AUGMENT_MS)
  assert.deepEqual([next.phase, next.match.augments[HOST.id].length], ['playing', 1])
  assert.deepEqual(catchUp(current.game, current.players, 1_000 + AUGMENT_MS), next)
  const away = current.players.map((player) => ({ ...player, away: player.id === GUEST.id }))
  assert.equal(turnDeadline(current.game, away), 1_000 + AUGMENT_MS, 'the host is still choosing')
  const chosen = act({ ...current, players: away }, HOST, { action: 'augment', augment: current.game.match.offers[HOST.id][0], stat: 'komfort', game: 1 }, 2_000).room
  assert.equal(turnDeadline(chosen.game, chosen.players), 1_000 + AWAY_AUGMENT_MS)
})

test('server: whoever is the last one there wins the match', () => {
  const left = act(atBreak(), HOST, { action: 'leave' }, 2_000).room
  assert.equal(left.game.phase, 'finished')
  assert.deepEqual(publicRoom(left).game.winners, [GUEST.id])
  assert.deepEqual(gameRewards(left).map(({ player_id, card_count }) => [player_id, card_count]), [[GUEST.id, 3]])
})

test('server: only the lucky player sees the other card', () => {
  const current = room()
  const active = current.game.activeId
  const other = active === HOST.id ? GUEST.id : HOST.id
  const lucky = { ...current, game: own(current.game, { [active]: [...many('xray', 10), ...many('sidesleeper', 10)] }) }
  assert.deepEqual(Object.keys(privateView(lucky, active)).sort(), ['canSkip', 'hand', 'seen'])
  assert.deepEqual(Object.keys(privateView(lucky, other)), ['hand'])
  assert.ok(!JSON.stringify(publicRoom(lucky)).includes('stats'))
  assert.deepEqual([publicRoom(lucky).game.watchers, publicRoom(current).game.watchers], [[active], []], 'the others learn who sees their cards')
})

test('server: the host sets the rules in the lobby; they stay for the rematch', () => {
  const base = { code: 'MQ7K2', playerId: HOST.id, token: HOST.token, action: 'rules' }
  const rules = { bestOf: 3, targetTricks: 8, roundLimit: 20 }
  assert.deepEqual(parseRequest({ ...base, rules }).rules, rules)
  for (const wrong of [undefined, { ...rules, bestOf: 4 }, { ...rules, targetTricks: 4 }, { bestOf: 3 }]) assert.throws(() => parseRequest({ ...base, rules: wrong }), GameError)
  let current = createRoom('MQ7K2', { id: HOST.id, name: 'Ana', tokenHash: HOST.hash }, 0)
  current = act(current, GUEST, { action: 'join', name: 'Ben' }).room
  assert.deepEqual(publicRoom(current).rules, { bestOf: 7, targetTricks: 16, roundLimit: 30 })
  assert.throws(() => act(current, GUEST, { action: 'rules', rules }), GameError)
  current = act(current, HOST, { action: 'rules', rules }).room
  current = act(current, HOST, { action: 'start', specials: true, match: true }).room
  assert.deepEqual([current.game.match.bestOf, publicRoom(current).game.targetTricks, publicRoom(current).game.roundLimit], [3, 8, 20])
  assert.throws(() => act(current, HOST, { action: 'rules', rules }), GameError)
  const finished = { ...current, game: { ...current.game, phase: 'finished' } }
  assert.deepEqual(act(finished, HOST, { action: 'rematch' }).room.rules, rules)
  assert.deepEqual(readRules({ bestOf: 5 }), { bestOf: 5, targetTricks: 16, roundLimit: 30 }, 'rooms from before')
})
