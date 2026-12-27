import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { cardOdds, guaranteedRarity } from '../src/lib/booster-odds.ts'
import { lostMotifs, RECYCLE_COUNT, RECYCLE_REWARDS, recyclableCopies } from '../src/lib/recycling.ts'

const mods = (witterung) => ({ witterung, flecken: 0, ambiente: 0, komfort: 0, charakter: 0 })
const copy = (id, card_id, total, more = {}) => ({
  id, card_id, user_id: 'me', acquisition_type: 'booster', manual_entry_id: null, collectible_condition: 'good', stat_modifiers: mods(total), ...more,
})
const cards = [{ id: 'a', photographer_id: 'x' }, { id: 'b', photographer_id: 'me' }]

test('the best copy is no spare, and the weakest spare comes first', () => {
  const list = recyclableCopies(cards, [copy('a1', 'a', 0), copy('a2', 'a', 5), copy('a3', 'a', -5)])
  assert.deepEqual(list.map(({ id, spare }) => [id, spare]), [['a3', true], ['a1', true], ['a2', false]])
})

test('creator and editor copies are never offered', () => {
  const list = recyclableCopies(cards, [
    copy('b1', 'b', 0, { acquisition_type: 'gift' }), copy('b2', 'b', 0, { manual_entry_id: 'b' }), copy('b3', 'b', -1),
  ])
  assert.deepEqual(list.map(({ id, spare }) => [id, spare]), [['b3', true]])
})

test('a motif is lost only when every copy goes', () => {
  const copies = [copy('a1', 'a', 0), copy('a2', 'a', 0), copy('b1', 'b', 0)]
  assert.deepEqual(lostMotifs(copies, ['a1', 'b1']), ['b'])
  assert.deepEqual(lostMotifs(copies, ['a1', 'a2']), ['a'])
})

test('recycling a whole booster returns between a fifth and three tenths of its price', () => {
  const packs = [
    { name: 'Standard Pack', price: 100, card_count: 5, w: { common: 78, rare: 17, epic: 4, legendary: 1 } },
    { name: 'Premium Pack', price: 225, card_count: 7, w: { common: 61, rare: 28, epic: 8.5, legendary: 2.5 } },
    { name: 'Mega Pack', price: 350, card_count: 10, w: { common: 58, rare: 29, epic: 10, legendary: 3 } },
  ]
  const value = (odds) => Object.entries(odds).reduce((sum, [rarity, chance]) => sum + chance * RECYCLE_REWARDS[rarity] / RECYCLE_COUNT, 0)
  for (const pack of packs) {
    const share = (value(cardOdds(pack.w, guaranteedRarity(pack))) + (pack.card_count - 1) * value(cardOdds(pack.w))) / pack.price
    assert.ok(share > .2 && share < .3, `${pack.name}: ${share}`)
  }
})

test('the database pays the same rewards', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261227220031_recycle_cards.sql', import.meta.url), 'utf8')
  for (const [rarity, coins] of Object.entries(RECYCLE_REWARDS)) assert.ok(sql.includes(`WHEN '${rarity}' THEN ${coins}`), rarity)
})
