import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  advance, autoPlay, createGame, mayPlaySpecial, passReaction, pendingReactors, reactionOf,
  playSpecial, playTrick, QuartettMoveError, REVEAL_MS, specialProgress, STAT_KEYS,
} from '../src/lib/quartett-engine.ts'
import { junkLeft, REACT_MS, SPECIAL_SHOW_MS, UNLOCK_SHOW_MS } from '../src/lib/specials.ts'
import { applyAction, catchUp, createRoom, GameError, handFor, parseRequest, privateView, publicGame, turnDeadline } from '../supabase/functions/game/logic.ts'
import { catalogueCard } from './helpers/cards.mjs'

let serial = 0
/** A card whose five values are all the same, unless told otherwise. */
const card = (value, stats = {}) => ({
  id: `c${serial += 1}`, name: 'Matratze', rarity: 'common',
  stats: { ...Object.fromEntries(STAT_KEYS.map((key) => [key, value])), ...stats },
})
const cards = (...values) => values.map((value) => typeof value === 'number' ? card(value) : value)

function game(hands, options = {}) {
  const ids = Object.keys(hands)
  return createGame(ids.map((id) => ({ id, name: id })), [], { hands, specials: true, startingPlayerId: 'a', ...options })
}
const give = (state, ready) => ({ ...state, specials: { ...state.specials, ready: { ...state.specials.ready, ...ready } } })
/** Plays a whole round without reactions. */
function round(state, stat = 'komfort') {
  let next = playTrick(state, state.activeId, stat)
  if (next.phase === 'reacting') next = autoPlay(next)
  return advance(next)
}
const totalCards = (state) => Object.values(state.piles).flat().length + state.pot.length

test('without Special Actions nothing changes', () => {
  const state = playTrick(game({ a: cards(90, 90), b: cards(10, 10) }, { specials: false }), 'a', 'komfort')
  assert.equal(state.phase, 'reveal')
  assert.equal(state.revealEndsAt, REVEAL_MS)
  assert.equal(state.specials, null)
})

test('shield: announcing the same stat three times in a row unlocks it for that player only', () => {
  let state = game({ a: cards(60, 60, 60, 60, 60, 60), b: cards(40, 40, 40, 40, 40, 40) })
  state = round(round(state, 'komfort'), 'komfort')
  assert.deepEqual([specialProgress(state, 'a').shield, specialProgress(state, 'b').shield], [2, 0])
  state = round(state, 'flecken')
  assert.equal(specialProgress(state, 'a').shield, 1, 'another stat starts over')
  state = round(state, 'flecken')
  const announced = playTrick(state, 'a', 'flecken')
  const reveal = announced.phase === 'reacting' ? autoPlay(announced) : announced
  assert.deepEqual(reveal.lastTrick.unlocked.filter((item) => item.special === 'shield').map((item) => item.playerId), ['a'])
  assert.equal(reveal.lastTrick.revealMs, REVEAL_MS + UNLOCK_SHOW_MS)
})

test('shield: announcements by others in between do not matter', () => {
  let state = game({ a: cards(60, 60, 60, 60, 60, 60), b: cards(40, 40, 40, 40, 40, 40) })
  state = { ...round(round(state)), activeId: 'b' }
  state = { ...round(state, 'flecken'), activeId: 'a' }
  assert.equal(specialProgress(state, 'a').shield, 2)
  assert.ok(round(state).specials.ready.a.includes('shield'))
})

test('shield: the card goes back under the own pile when the trick is lost', () => {
  const start = give(game({ a: cards(10, 20, 30), b: cards(90, 90, 90) }), { a: ['shield'] })
  const laid = start.piles.a[0]
  const state = playTrick(playSpecial(start, 'a', 'shield'), 'a', 'komfort')
  assert.equal(state.lastTrick.winnerId, 'b')
  assert.deepEqual(state.piles.a.at(-1), laid)
  assert.equal(state.piles.a.length, 3)
  assert.equal(state.piles.b.length, 3)
  assert.equal(state.lastTrick.gained, 0)
  assert.deepEqual(state.specials.ready.a, [])
})

test('shield: whoever chose the value stays on turn after losing; as a reaction it changes nothing about the turn', () => {
  const start = give(game({ a: cards(50, 50), b: cards(90, 90), c: cards(10, 10) }), { a: ['shield'], c: ['shield'] })
  const next = (state) => advance(autoPlay(state)).activeId
  assert.equal(next(playTrick(playSpecial(start, 'a', 'shield'), 'a', 'komfort')), 'a')
  assert.equal(next(playTrick(start, 'a', 'komfort')), 'b')
  assert.equal(next(playSpecial(playTrick(start, 'a', 'komfort'), 'c', 'shield')), 'b')
})

test('shield: the winner gets no trick, unless someone without a shield lost as well', () => {
  const duel = give(game({ a: cards(90, 90, 90), b: cards(10, 10, 10) }), { a: ['allin'], b: ['shield'] })
  const held = playSpecial(playTrick(duel, 'a', 'komfort'), 'b', 'shield')
  assert.deepEqual([held.lastTrick.winnerId, held.lastTrick.points, held.tricks.a], ['a', 0, 0])
  const allIn = playSpecial(playTrick(playSpecial(duel, 'a', 'allin'), 'a', 'komfort'), 'b', 'shield')
  assert.deepEqual([allIn.lastTrick.points, allIn.tricks.a], [0, 0])
  const open = autoPlay(playTrick(duel, 'a', 'komfort'))
  assert.deepEqual([open.lastTrick.points, open.tricks.a], [1, 1])
  const three = give(game({ a: cards(90, 90), b: cards(10, 10), c: cards(20, 20) }), { b: ['shield'] })
  assert.equal(playSpecial(playTrick(three, 'a', 'komfort'), 'b', 'shield').tricks.a, 1)
})

test('shield on the last card prevents being knocked out', () => {
  let state = give(game({ a: cards(10, 10), b: cards(90, 90) }), { a: ['shield'] })
  state = { ...state, piles: { a: state.piles.a.slice(0, 1), b: [...state.piles.b, state.piles.a[1]] } }
  state = advance(playTrick(playSpecial(state, 'a', 'shield'), 'a', 'komfort'))
  assert.equal(state.phase, 'playing')
  assert.equal(state.piles.a.length, 1)
})

test('flip: three tricks lost by 25 or more unlock it, also with closer ones in between', () => {
  let state = game({ a: cards(70, 70, 70, 70, 70, 70), b: cards(45, 46, 45, 40, 40, 40), c: cards(60, 60, 60, 60, 60, 60) })
  state = round(state)
  assert.deepEqual(['a', 'b', 'c'].map((id) => specialProgress(state, id).flip), [0, 1, 0])
  state = round(state)
  assert.equal(specialProgress(state, 'b').flip, 1, 'a gap of 24 neither counts nor resets')
  state = round(round(state))
  assert.ok(state.specials.ready.b.includes('flip'))
  assert.ok(!state.specials.ready.a.includes('flip') && !state.specials.ready.c.includes('flip'))
  state = round(state)
  assert.equal(specialProgress(state, 'b').flip, 0, 'nothing is collected while one is waiting')
})

test('flip: the lowest value wins, two flips cancel each other out', () => {
  const start = give(game({ a: cards(76, 80), b: cards(10, 10), c: cards(5, 5) }), { b: ['flip'], c: ['flip'] })
  let state = playTrick(start, 'a', 'komfort', { now: 100 })
  assert.equal(state.phase, 'reacting')
  state = playSpecial(state, 'b', 'flip', { now: 200 })
  assert.equal(state.phase, 'reacting', 'c may still answer')
  const single = passReaction(state, 'c', { now: 300 })
  assert.equal(single.lastTrick.winnerId, 'c')
  assert.equal(specialProgress(single, 'a').flip, 1, 'the distance to the winner counts in a flipped trick too')
  assert.equal(playSpecial(state, 'c', 'flip', { now: 300 }).lastTrick.winnerId, 'a')
})

test('junk: three lost tricks in a row unlock it; everyone has their own three with a shrinking bonus', () => {
  let state = game({ a: cards(50, 50, 50, 50, 50, 50), b: cards(10, 10, 10, 10, 10, 10) })
  state = round(round(round(state)))
  assert.ok(state.specials.ready.b.includes('junk'))

  const amounts = []
  state = game({ a: cards(50, 50, 50, 50, 50), b: cards(35, 35, 35, 35, 35) })
  for (const player of ['a', 'b', 'a', 'a']) {
    state = give({ ...state, activeId: player }, { a: ['junk'], b: ['junk'] })
    state = playSpecial(state, player, 'junk', { stat: 'komfort' })
    amounts.push(state.specials.active[0].amount)
    state = playTrick(state, player, 'komfort')
    state = advance(state.phase === 'reacting' ? autoPlay(state) : state)
  }
  assert.deepEqual(amounts, [30, 30, 20, 10])
  assert.deepEqual(state.specials.junkPlayed, { a: 3, b: 1 })
  assert.deepEqual([0, 1, 2, 3, 4].map((used) => junkLeft(used)), [3, 2, 1, 0, 0])
  assert.ok(state.specials.ready.b.includes('junk'), 'the others keep theirs')
})

test('junk: whoever has played three cannot unlock another', () => {
  let state = game({ a: cards(50, 50, 50, 50, 50), b: cards(10, 10, 10, 10, 10) })
  state = { ...state, specials: { ...state.specials, junkPlayed: { b: 3 } } }
  state = round(round(round(state)))
  assert.ok(!state.specials.ready.b.includes('junk'))
})

test('a game started under the previous rules goes on', () => {
  let state = game({ a: cards(90, 90, 90, 90, 90), b: cards(10, 10, 10, 10, 10) })
  const streak = { high: 2, junk: 0, allin: 0, shot: 0 }
  const { junkPlayed: _, ...rest } = state.specials
  state = { ...state, specials: { ...rest, junkUsed: 2, streaks: { a: streak, b: streak } } }
  state = round(round(round(state)))
  assert.deepEqual([...state.specials.ready.b].sort(), ['flip', 'junk'])
  assert.ok(state.specials.ready.a.includes('shield'))
  state = playSpecial(playTrick(state, 'a', 'komfort'), 'b', 'junk')
  assert.equal(state.specials.active[0].amount, 30)
})

test('junk: raises the chosen stat only, in a reaction always the announced one', () => {
  const start = give(game({ a: cards(50, 50), b: cards(35, 35) }), { a: ['junk'], b: ['junk'] })
  assert.throws(() => playSpecial(start, 'a', 'junk'), QuartettMoveError)
  const other = playSpecial(start, 'a', 'junk', { stat: 'flecken' })
  assert.equal(autoPlay(playTrick(other, 'a', 'komfort')).lastTrick.plays[0].value, 50)
  const answered = playSpecial(playTrick(start, 'a', 'komfort'), 'b', 'junk', { stat: 'flecken' })
  assert.equal(answered.specials.active[0].stat, 'komfort')
  assert.equal(answered.lastTrick.winnerId, 'b')
  assert.equal(answered.lastTrick.plays[1].value, 65)
})

test('all in: three won tricks unlock it, then the next card is at stake too', () => {
  let state = game({ a: cards(50, 50, 50, 50, 50, 50), b: cards(10, 10, 10, 10, 10, 10) })
  state = round(round(round(state)))
  assert.ok(state.specials.ready.a.includes('allin'))
  const start = give(game({ a: cards(50, 50, 50), b: cards(10, 10, 10) }), { a: ['allin'] })
  const won = playTrick(playSpecial(start, 'a', 'allin'), 'a', 'komfort')
  assert.deepEqual([won.piles.a.length, won.piles.b.length, won.lastTrick.gained], [5, 1, 2])
  assert.equal(totalCards(won), 6)
})

test('all in: a shield saves the played card but not the second one; a tie moves both into the pot', () => {
  const start = give(game({ a: cards(50, 50, 50), b: cards(10, 10, 10) }), { a: ['allin'], b: ['shield'] })
  const state = playSpecial(playTrick(playSpecial(start, 'a', 'allin'), 'a', 'komfort'), 'b', 'shield')
  assert.deepEqual([state.piles.a.length, state.piles.b.length], [4, 2])
  const tie = playTrick(playSpecial(give(game({ a: cards(50, 50, 50), b: cards(50, 50, 50) }), { a: ['allin'] }), 'a', 'allin'), 'a', 'komfort')
  assert.equal(tie.pot.length, 4)
})

test('shot: five lost tricks in a row unlock it, then the own value counts double', () => {
  let state = game({ a: cards(50, 50, 50, 50, 50, 50, 50), b: cards(30, 30, 30, 30, 30, 30, 30) })
  for (let index = 0; index < 4; index += 1) state = round(state)
  assert.equal(specialProgress(state, 'b').shot, 4)
  state = round(state)
  assert.ok(state.specials.ready.b.includes('shot'))
  state = playSpecial(playTrick(state, 'a', 'komfort'), 'b', 'shot')
  assert.equal(state.lastTrick.plays[1].value, 60)
  assert.equal(state.lastTrick.winnerId, 'b')
})

test('a tie ends losing and winning streaks', () => {
  const state = round(round(game({ a: cards(50, 50, 50), b: cards(10, 50, 50) })))
  assert.equal(specialProgress(state, 'a').allin, 0)
  assert.equal(specialProgress(state, 'b').junk, 0)
})

test('turn order: one action per trick, only at the right moment, only what is unlocked', () => {
  const start = give(game({ a: cards(50, 50), b: cards(10, 10) }), { a: ['shield', 'allin'], b: ['flip'] })
  assert.throws(() => playSpecial(start, 'b', 'flip'), QuartettMoveError)
  assert.throws(() => playSpecial(start, 'a', 'shot'), QuartettMoveError)
  const played = playSpecial(start, 'a', 'shield')
  assert.throws(() => playSpecial(played, 'a', 'allin'), QuartettMoveError)
  const reacting = playTrick(played, 'a', 'komfort')
  assert.deepEqual(pendingReactors(reacting), ['b'])
  assert.throws(() => playSpecial(reacting, 'a', 'allin'), QuartettMoveError)
  assert.throws(() => passReaction(reacting, 'a'), QuartettMoveError)
  assert.deepEqual(advance(passReaction(reacting, 'b')).specials.active, [])
})

test('the clock waits until played actions have been shown', () => {
  const start = give(game({ a: cards(50, 50), b: cards(10, 10) }), { a: ['shield'], b: ['flip'] })
  const reacting = playTrick(playSpecial(start, 'a', 'shield', { now: 1_000 }), 'a', 'komfort', { now: 1_500 })
  assert.equal(reacting.turnEndsAt, 1_000 + SPECIAL_SHOW_MS + REACT_MS)
  const state = playSpecial(reacting, 'b', 'flip', { now: 2_000 })
  assert.equal(state.specials.active[1].showAt, 1_000 + SPECIAL_SHOW_MS, 'shown one after the other')
  assert.equal(state.lastTrick.introMs, 2 * SPECIAL_SHOW_MS - 1_000)
  assert.equal(state.revealEndsAt, 2_000 + state.lastTrick.revealMs)
})

test('reactions stay secret until everyone has decided, then show one after the other', () => {
  const start = give(game({ a: cards(50, 50), b: cards(35, 35), c: cards(30, 30) }), { a: ['shield'], b: ['junk'], c: ['shot'] })
  const announced = playTrick(playSpecial(start, 'a', 'shield', { now: 0 }), 'a', 'komfort', { now: 5_000 })
  const chosen = playSpecial(announced, 'b', 'junk', { now: 6_000 })
  assert.deepEqual([chosen.specials.active.length, chosen.specials.ready.b, chosen.specials.junkPlayed], [1, ['junk'], {}], 'nothing public has changed')
  assert.deepEqual([pendingReactors(chosen), reactionOf(chosen, 'b').special, reactionOf(chosen, 'c')], [['c'], 'junk', null])
  assert.throws(() => playSpecial(chosen, 'b', 'junk'), QuartettMoveError)
  const settled = playSpecial(chosen, 'c', 'shot', { now: 8_000 })
  assert.deepEqual(settled.lastTrick.specials.map(({ playerId, showAt }) => [playerId, showAt]), [['a', 0], ['b', 8_000], ['c', 8_000 + SPECIAL_SHOW_MS]])
  assert.deepEqual([settled.specials.ready.b, settled.specials.junkPlayed, settled.lastTrick.introMs], [[], { b: 1 }, 2 * SPECIAL_SHOW_MS])
  assert.deepEqual(autoPlay(chosen, { now: 10_000 }).lastTrick.specials.map((entry) => entry.playerId), ['a', 'b'], 'what was chosen counts when time runs out')
})

test('random games always end, never lose a card and hold at most one of each action', () => {
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let run = 0; run < 400; run += 1) {
    const ids = ['a', 'b', 'c', 'd'].slice(0, 2 + run % 3)
    let state = game(Object.fromEntries(ids.map((id) => [id, Array.from({ length: 6 }, () => card(0, Object.fromEntries(STAT_KEYS.map((key) => [key, Math.floor(random() * 101)]))))])),
      run % 2 ? { maxRounds: 30 } : { targetTricks: 8 })
    const total = ids.length * 6
    for (let step = 0; state.phase !== 'finished'; step += 1) {
      assert.ok(step < 1_000, 'game never ends')
      const player = ids.find((id) => mayPlaySpecial(state, id) && state.specials.ready[id].length > 0)
      if (player && random() < 0.6) {
        const options = state.specials.ready[player]
        state = playSpecial(state, player, options[Math.floor(random() * options.length)], { stat: 'komfort' })
      } else if (state.phase === 'reveal') state = advance(state)
      else state = autoPlay(state)
      assert.equal(totalCards(state), total)
      assert.ok(Object.values(state.specials.junkPlayed).every((count) => count <= 3))
      for (const list of Object.values(state.specials.ready)) assert.equal(new Set(list).size, list.length)
    }
  }
})

// ── Server ───────────────────────────────────────────────────────────

const HOST = { id: '11111111-1111-4111-8111-111111111111', token: 'a'.repeat(64), hash: 'hash-host' }
const GUEST = { id: '22222222-2222-4222-8222-222222222222', token: 'b'.repeat(64), hash: 'hash-guest' }
const deck = Array.from({ length: 8 }, (_, index) => catalogueCard(`card-${index}`))
const act = (room, player, request, now = 1_000) => applyAction(room,
  { code: 'MQ7K2', playerId: player.id, token: player.token, ...request }, { now, tokenHash: player.hash, deck, random: () => 0 })

function room(start = { specials: true }, others = []) {
  let next = createRoom('MQ7K2', { id: HOST.id, name: 'Ana', tokenHash: HOST.hash }, 0)
  next = act(next, GUEST, { action: 'join', name: 'Ben' }).room
  for (const player of others) next = act(next, player, { action: 'join', name: 'Cem' }).room
  return act(next, HOST, { action: 'start', ...start }).room
}

test('server: only browsers that know Special Actions start a game with them', () => {
  assert.ok(room().game.specials)
  assert.ok(!room({}).game.specials)
  const base = { code: 'MQ7K2', playerId: HOST.id, token: HOST.token }
  assert.equal(parseRequest({ ...base, action: 'start' }).specials, false)
  assert.throws(() => parseRequest({ ...base, action: 'special', special: 'bombe', round: 1 }), GameError)
  assert.throws(() => parseRequest({ ...base, action: 'special', special: 'junk', stat: 'gewicht', round: 1 }), GameError)
  assert.deepEqual(parseRequest({ ...base, action: 'special', special: 'flip', round: 2 }), { ...base, action: 'special', special: 'flip', round: 2 })
})

test('server: only the player knows their own reaction', () => {
  const third = { id: '3'.repeat(8) + GUEST.id.slice(8), token: 'c'.repeat(64), hash: 'hash-c' }
  let current = room({ specials: true }, [third])
  current = { ...current, game: give(current.game, { [GUEST.id]: ['flip'], [third.id]: ['shot'] }) }
  current = act(current, HOST, { action: 'pick', stat: 'komfort', round: 1 }).room
  const before = publicGame(current.game, current.players).specials
  const chosen = act(current, GUEST, { action: 'special', special: 'flip', round: 1 }, 1_500).room
  assert.deepEqual(publicGame(chosen.game, chosen.players).specials, { ...before, reactors: [third.id] })
  assert.equal(privateView(chosen, GUEST.id).reaction.special, 'flip')
  assert.equal(privateView(chosen, HOST.id).reaction, undefined)
})

test('server: reaction window, public view and time limit', () => {
  let current = room()
  assert.equal(current.game.activeId, HOST.id)
  current = { ...current, game: give(current.game, { [GUEST.id]: ['flip'] }) }
  current = act(current, HOST, { action: 'pick', stat: 'komfort', round: 1 }).room
  const view = publicGame(current.game, current.players)
  assert.equal(view.phase, 'reacting')
  assert.deepEqual([view.specials.announced, view.specials.reactors], ['komfort', [GUEST.id]])
  assert.ok(!JSON.stringify(view).includes('stats'), 'no card is shown before the reveal')
  assert.ok(handFor(current, GUEST.id))

  assert.equal(catchUp(current.game, current.players, 1_000 + REACT_MS - 1).phase, 'reacting')
  assert.equal(catchUp(current.game, current.players, 1_000 + REACT_MS).phase, 'reveal')
  const away = current.players.map((player) => player.id === GUEST.id ? { ...player, away: true } : player)
  assert.equal(turnDeadline(current.game, away), 1_000)

  const flipped = act(current, GUEST, { action: 'special', special: 'flip', round: 1 }, 2_000).room
  assert.equal(flipped.game.phase, 'reveal')
  assert.equal(act(flipped, GUEST, { action: 'special', special: 'flip', round: 1 }, 2_100).changed, false, 'a double tap is ignored')
  assert.equal(act(current, GUEST, { action: 'pass', round: 1 }, 2_000).room.game.lastTrick.specials.length, 0)
})
