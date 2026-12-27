import assert from 'node:assert/strict'
import test from 'node:test'
import { cardOdds, formatOdds, guaranteedRarity, packOdds } from '../src/lib/booster-odds.ts'

const standard = { name: 'Standard Pack', card_count: 5, rarity_weights: { common: 78, rare: 17, epic: 4, legendary: 1 } }
const mega = { name: 'Mega Pack', card_count: 10, rarity_weights: { common: 58, rare: 29, epic: 10, legendary: 3 } }
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`)

test('odds per card add up to one, whatever the weights sum to', () => {
  near(cardOdds(standard.rarity_weights).legendary, .01)
  near(cardOdds({ common: 1, rare: 1, epic: 1, legendary: 1 }).epic, .25)
  near(Object.values(cardOdds(mega.rarity_weights, 'rare')).reduce((a, b) => a + b), 1)
})

test('the guaranteed card only draws from its rarity upwards', () => {
  assert.equal(guaranteedRarity(standard), 'common')
  assert.equal(guaranteedRarity(mega), 'rare')
  const odds = cardOdds(mega.rarity_weights, 'rare')
  assert.equal(odds.common, 0)
  near(odds.legendary, 3 / 42)
})

test('odds per pack include the guaranteed card', () => {
  near(packOdds(standard, 'legendary'), 1 - .99 ** 5)
  near(packOdds(mega, 'legendary'), 1 - (1 - 3 / 42) * .97 ** 9)
})

test('odds are shown in German notation', () => {
  assert.equal(formatOdds(.085), '8,5 %')
  assert.equal(formatOdds(.0490, 0), '5 %')
})
