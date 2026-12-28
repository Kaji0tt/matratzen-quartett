import assert from 'node:assert/strict'
import { test } from 'node:test'
import { advance, autoPlay, bestStat, createGame, playTrick, QuartettMoveError, rankPlayers, statValue, winners } from '../src/lib/quartett-engine.ts'

function card(id, stats) {
  return {
    id, name: `Karte ${id}`, description: '', rarity: 'common', image_url: '', location: '', city: 'Berlin', country: 'DE',
    stats: { witterung: 50, flecken: 50, ambiente: 50, komfort: 50, charakter: 50, ...stats },
    photographer_id: 'test', photographer_username: 'test', created_at: '2026-01-01T00:00:00Z',
    is_approved: true, report_count: 0, attributes: [],
  }
}

const players = [{ id: 'a', name: 'Ana' }, { id: 'b', name: 'Ben' }]
// Identity shuffle keeps the deal predictable: cards alternate a, b, a, b …
const noShuffle = () => 0.999999

function game(deck, options = {}) {
  return createGame(players, deck, { random: noShuffle, now: 1000, ...options })
}

test('deals the deck evenly and drops the remainder', () => {
  const deck = ['1', '2', '3', '4', '5'].map((id) => card(id))
  const state = game(deck)
  assert.equal(state.piles.a.length, 2)
  assert.equal(state.piles.b.length, 2)
  assert.equal(Object.keys(state.cards).length, 4)
  assert.equal(state.activeId, 'a')
  assert.equal(state.turnEndsAt, 1000 + 25_000)
})

test('rejects too few players, duplicate seats and decks that are too small', () => {
  assert.throws(() => createGame([players[0]], [card('1'), card('2')]))
  assert.throws(() => createGame([players[0], players[0]], [card('1'), card('2'), card('3'), card('4')]))
  assert.throws(() => createGame(players, [card('1'), card('2')]))
})

test('the higher value wins both cards and the winner chooses next', () => {
  const state = game([card('1', { komfort: 10 }), card('2', { komfort: 90 }), card('3'), card('4')])
  assert.deepEqual(state.piles, { a: ['1', '3'], b: ['2', '4'] })
  const after = playTrick(state, 'a', 'komfort', { now: 2000 })
  assert.equal(after.phase, 'reveal')
  assert.equal(after.lastTrick.winnerId, 'b')
  assert.deepEqual(after.piles, { a: ['3'], b: ['4', '2', '1'] })
  assert.equal(after.tricks.b, 1)
  assert.equal(after.activeId, 'b')
})

test('only the active player may choose, and only while playing', () => {
  const state = game([card('1'), card('2'), card('3'), card('4')])
  assert.throws(() => playTrick(state, 'b', 'komfort'), QuartettMoveError)
  const revealed = playTrick(state, 'a', 'komfort')
  assert.throws(() => playTrick(revealed, revealed.activeId, 'komfort'), QuartettMoveError)
  assert.throws(() => playTrick(state, 'a', 'gewicht'), QuartettMoveError)
})

test('a tie puts the cards in the pot and the pot goes to the next winner', () => {
  const state = game([
    card('1', { ambiente: 40 }), card('2', { ambiente: 40 }),
    card('3', { ambiente: 80 }), card('4', { ambiente: 20 }),
  ])
  const tied = playTrick(state, 'a', 'ambiente')
  assert.equal(tied.lastTrick.winnerId, null)
  assert.deepEqual(tied.pot, ['1', '2'])
  assert.equal(tied.activeId, 'a')
  const next = advance(tied, { now: 5000 })
  assert.equal(next.phase, 'playing')
  assert.equal(next.round, 2)
  const won = playTrick(next, 'a', 'ambiente')
  assert.equal(won.lastTrick.winnerId, 'a')
  assert.equal(won.lastTrick.wonCards, 4)
  assert.deepEqual(won.pot, [])
})

test('the game ends when one player holds every card', () => {
  const state = game([card('1', { charakter: 99 }), card('2', { charakter: 1 }), card('3', { charakter: 99 }), card('4', { charakter: 1 })])
  const first = advance(playTrick(state, 'a', 'charakter'))
  const done = advance(playTrick(first, 'a', 'charakter'))
  assert.equal(done.phase, 'finished')
  assert.deepEqual(done.ranking, ['a', 'b'])
  assert.deepEqual(winners(done), ['a'])
  assert.equal(done.piles.a.length, 4)
})

test('the round limit ends the game and ranks by cards, then tricks', () => {
  const state = game([card('1', { komfort: 90 }), card('2', { komfort: 10 }), card('3'), card('4'), card('5'), card('6')], { maxRounds: 1 })
  const done = advance(playTrick(state, 'a', 'komfort'))
  assert.equal(done.phase, 'finished')
  assert.equal(done.ranking[0], 'a')
})

test('auto play uses the strongest stat of the active card', () => {
  const strong = card('1', { flecken: 97 })
  assert.equal(bestStat(strong), 'flecken')
  const state = game([strong, card('2'), card('3'), card('4')])
  const after = autoPlay(state, { now: 3000 })
  assert.equal(after.lastTrick.stat, 'flecken')
  assert.equal(after.lastTrick.autoPicked, true)
})

test('a player who runs out of cards hands the turn to the next player', () => {
  const three = [...players, { id: 'c', name: 'Cem' }]
  const deck = [
    card('1', { witterung: 10 }), card('2', { witterung: 90 }), card('3', { witterung: 50 }),
    card('4'), card('5'), card('6'),
  ]
  const state = createGame(three, deck, { random: noShuffle })
  const after = advance(playTrick(state, 'a', 'witterung'))
  assert.equal(after.activeId, 'b')
  assert.equal(after.piles.a.length, 1)
})

test('the condition of a card changes its values, but never below zero', () => {
  const modifiers = { witterung: 3, flecken: -5, ambiente: 0, komfort: 5, charakter: -5 }
  const worn = { ...card('1', { flecken: 2, komfort: 100 }), stat_modifiers: modifiers }
  assert.equal(statValue(worn, 'witterung'), 53)
  assert.equal(statValue(worn, 'flecken'), 0)
  assert.equal(statValue(worn, 'komfort'), 105)
  const state = game([worn, card('2', { komfort: 104 }), card('3'), card('4')])
  assert.equal(playTrick(state, 'a', 'komfort').lastTrick.winnerId, 'a')
})

test('cards count before tricks in the ranking', () => {
  const state = { ...game(['1', '2', '3', '4'].map((id) => card(id))), phase: 'finished', piles: { a: ['1'], b: ['2', '3', '4'] }, tricks: { a: 3, b: 1 } }
  assert.deepEqual(rankPlayers(state), ['b', 'a'])
})

test('with a target, whoever wins that many tricks first wins, however many cards the others hold', () => {
  const deck = Array.from({ length: 12 }, (_, index) => card(String(index), { komfort: index % 2 ? 10 : 90 }))
  let state = game(deck, { targetTricks: 3, maxRounds: 1 })
  state = advance(playTrick(state, 'a', 'komfort'))
  assert.equal(state.phase, 'playing', 'the round limit no longer counts')
  state = { ...state, piles: { a: state.piles.a.slice(0, 2), b: [...state.piles.b, ...state.piles.a.slice(2)] } }
  state = advance(playTrick(state, 'a', 'komfort'))
  state = playTrick(state, 'a', 'komfort')
  assert.deepEqual([state.tricks.a, state.phase], [3, 'reveal'])
  state = advance(state)
  assert.equal(state.phase, 'finished')
  assert.ok(state.piles.b.length > 0)
  assert.deepEqual(state.ranking, ['a', 'b'])
  assert.deepEqual(winners(state), ['a'])
})

test('with a target, the last player holding cards wins early, even with fewer tricks', () => {
  const start = game([card('1', { komfort: 90 }), card('2', { komfort: 10 }), card('3'), card('4')], { targetTricks: 8 })
  const state = { ...start, piles: { a: ['1', '3', '4'], b: ['2'] }, tricks: { a: 1, b: 5 } }
  const done = advance(playTrick(state, 'a', 'komfort'))
  assert.equal(done.phase, 'finished')
  assert.deepEqual(done.ranking, ['a', 'b'])
  assert.deepEqual(winners(done), ['a'])
})
