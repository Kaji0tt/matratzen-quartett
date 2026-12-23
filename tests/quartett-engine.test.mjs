import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  advance, autoPlay, bestStat, createGame, playTrick, QuartettMoveError, rankPlayers, winners,
} from '../src/lib/quartett-engine.ts'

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

test('sprint: the first player to reach the trick target wins at once', () => {
  // a holds every strong card, so a wins each trick; 2 tricks is the target.
  const deck = Array.from({ length: 12 }, (_, index) => card(String(index + 1), { komfort: index % 2 === 0 ? 90 : 10 }))
  const state = game(deck, { targetTricks: 2 })
  const first = advance(playTrick(state, 'a', 'komfort'))
  assert.equal(first.phase, 'playing')
  const done = advance(playTrick(first, 'a', 'komfort'))
  assert.equal(done.phase, 'finished')
  assert.equal(done.tricks.a, 2)
  assert.deepEqual(winners(done), ['a'])
  assert.ok(done.piles.b.length > 0, 'b still had cards – the target ended the game, not the deck')
})

test('sprint ranks by tricks before cards, classic by cards before tricks', () => {
  const deck = ['1', '2', '3', '4'].map((id) => card(id))
  // a: fewer cards, more tricks. b: more cards, fewer tricks.
  const standings = { phase: 'finished', piles: { a: ['1'], b: ['2', '3', '4'] }, tricks: { a: 3, b: 1 } }
  const sprint = { ...game(deck, { targetTricks: 8 }), ...standings }
  const classic = { ...game(deck), ...standings }
  assert.deepEqual(rankPlayers(sprint), ['a', 'b'])
  assert.deepEqual(rankPlayers(classic), ['b', 'a'])
})

test('sprint: whoever takes every card still wins before the target is reached', () => {
  const state = game([card('1', { charakter: 99 }), card('2', { charakter: 1 }), card('3', { charakter: 99 }), card('4', { charakter: 1 })], { targetTricks: 8 })
  const done = advance(playTrick(advance(playTrick(state, 'a', 'charakter')), 'a', 'charakter'))
  assert.equal(done.phase, 'finished')
  assert.deepEqual(winners(done), ['a'])
})
