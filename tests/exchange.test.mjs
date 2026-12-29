import assert from 'node:assert/strict'
import test from 'node:test'
import { exchangeableCopies, lostMotifs } from '../src/lib/exchange.ts'
import { catalogueCard } from './helpers/cards.mjs'

const copy = (id, card_id, total, more = {}) => ({
  id, card_id, user_id: 'me', acquisition_type: 'achievement', manual_entry_id: null, collectible_condition: 'good',
  stat_modifiers: { witterung: total, flecken: 0, ambiente: 0, komfort: 0, charakter: 0 }, ...more,
})
const cards = [catalogueCard('r', { rarity: 'rare' }), catalogueCard('a'), catalogueCard('b', { photographer_id: 'me' })]
const list = (copies) => exchangeableCopies(cards, copies).map(({ id, spare }) => [id, spare])

test('the best copy is no spare; spares come first, common before rare, weakest first', () => {
  assert.deepEqual(list([copy('r1', 'r', -5), copy('r2', 'r', 5), copy('a1', 'a', 0), copy('a2', 'a', 5), copy('a3', 'a', -5)]),
    [['a3', true], ['a1', true], ['r1', true], ['a2', false], ['r2', false]])
})

test('creator and editor copies are never offered', () => {
  assert.deepEqual(list([copy('b1', 'b', 0, { acquisition_type: 'gift' }), copy('b2', 'b', 0, { manual_entry_id: 'b' }), copy('b3', 'b', -1)]), [['b3', true]])
})

test('a motif is lost only when every copy goes', () => {
  const copies = [copy('a1', 'a', 0), copy('a2', 'a', 0), copy('b1', 'b', 0)]
  assert.deepEqual(lostMotifs(copies, ['a1', 'b1']), ['b'])
  assert.deepEqual(lostMotifs(copies, ['a1', 'a2']), ['a'])
})
