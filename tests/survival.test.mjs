import assert from 'node:assert/strict'
import { test } from 'node:test'
import { startingCards, survivalOf } from '../src/lib/survival.ts'

test('the starting hand is derived from all cards in play, pot included', () => {
  assert.equal(startingCards({ a: 12, b: 12 }, 0, 2), 12)
  assert.equal(startingCards({ a: 3, b: 17 }, 4, 2), 12)
  assert.equal(startingCards({ a: 0, b: 9, c: 9, d: 2 }, 4, 4), 6)
})

test('the fewer cards, the closer to being knocked out', () => {
  assert.deepEqual([18, 12, 7, 6, 3, 2, 1, 0].map((cards) => survivalOf(cards, 12)),
    ['safe', 'safe', 'safe', 'warning', 'warning', 'critical', 'critical', 'out'])
})

test('nobody starts marked, even in the smallest deal', () => {
  assert.equal(survivalOf(4, 4), 'safe')
})
