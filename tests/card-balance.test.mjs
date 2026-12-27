import assert from 'node:assert/strict'
import test from 'node:test'
import { DEMO_CARDS } from '../src/lib/demo-cards.ts'
import { fitStats, STAT_BANDS, statsFit } from '../src/lib/card-balance.ts'

const stats = (...values) => Object.fromEntries(['witterung', 'flecken', 'ambiente', 'komfort', 'charakter'].map((key, index) => [key, values[index]]))
const rarities = Object.keys(STAT_BANDS)

test('any values can be moved into the range of any rarity', () => {
  let seed = 1
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const samples = [stats(0, 0, 0, 0, 0), stats(100, 100, 100, 100, 100), stats(50, 50, 50, 50, 50), stats(100, 0, 0, 0, 0)]
  for (let index = 0; index < 500; index += 1) samples.push(stats(...Array.from({ length: 5 }, () => Math.floor(random() * 101))))
  for (const sample of samples) for (const rarity of rarities) {
    const fitted = fitStats(sample, rarity)
    assert.ok(statsFit(fitted, rarity), `${rarity} ${JSON.stringify(sample)} became ${JSON.stringify(fitted)}`)
    assert.ok(Object.values(fitted).every((value) => Number.isInteger(value) && value >= 0 && value <= 100))
    for (const a of Object.keys(sample)) for (const b of Object.keys(sample)) {
      if (sample[a] > sample[b]) assert.ok(fitted[a] >= fitted[b], `order of ${a} and ${b} changed`)
    }
  }
})

test('values that already fit stay as they are', () => {
  const fitting = stats(61, 63, 24, 39, 30)
  assert.deepEqual(fitStats(fitting, 'common'), fitting)
})

test('with the best condition common stays at 75, epic below 100', () => {
  assert.equal(STAT_BANDS.common.peak[1] + 5, 75)
  assert.ok(STAT_BANDS.epic.peak[1] + 5 < 100)
})

test('demo cards follow the same ranges', () => {
  for (const card of DEMO_CARDS) assert.ok(statsFit(card.stats, card.rarity), card.name)
})
