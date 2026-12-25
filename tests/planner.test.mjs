process.env.TZ = 'Europe/London'

import assert from 'node:assert/strict'
import test from 'node:test'
import { predictTime, readFitness } from '../src/lib/fitness.ts'
import { addDays } from '../src/lib/plan.ts'
import { assess, chooseDays, easyPaceFor, makePlan, mondayOf, weekdayOf } from '../src/lib/planner.ts'

const KM = { '5k': 5, '10k': 10, half: 21.0975, marathon: 42.195 }
const PEAK = { '5k': 8, '10k': 12, half: 18, marathon: 32 }
const TAPER = { '5k': 1, '10k': 1, half: 2, marathon: 3 }
const race = (type, date, changes) => ({
  id: 'r', name: 'Test', date, type, distanceKm: KM[type], targetSec: null,
  active: true, trainingFor: null, plan: null, ...changes,
})
const answers = (changes) => ({
  start: '2027-01-04', days: [1, 2, 3, 5, 6], longDay: 6, felt: 'ok', injury: false,
  fitness: { weeklyKm: 25, runsPerWeek: 3, longestKm: 10, halfPace: 340 }, ...changes,
})
const all = (plan) => plan.weeks.flatMap((w) => w.sessions)
const training = (w) => w.sessions.filter((s) => s.kind !== 'race')
const total = (w) => training(w).reduce((t, s) => t + s.km, 0)
const long = (w) => Math.max(0, ...training(w).map((s) => s.km))

/** Many made-up people and races, to check the rules hold for all of them. */
function* everyone() {
  const fitness = [
    { weeklyKm: null, runsPerWeek: null, longestKm: null, halfPace: null },
    { weeklyKm: 6, runsPerWeek: 1, longestKm: 4, halfPace: 420 },
    { weeklyKm: 19, runsPerWeek: 2.5, longestKm: 12, halfPace: 345 },
    { weeklyKm: 45, runsPerWeek: 5, longestKm: 16, halfPace: 290 },
    { weeklyKm: 8, runsPerWeek: 1, longestKm: 20, halfPace: 330 },
  ]
  const days = [[[5, 6], 6], [[0, 1, 2, 3, 4, 5, 6], 6], [[1, 3, 5], 5], [[4, 5, 6], 6], [[0, 2, 6], 0]]
  for (const type of Object.keys(KM))
    for (const f of fitness)
      for (const [free, longDay] of days)
        for (const felt of ['easy', 'ok', 'hard'])
          for (const start of ['2027-01-04', '2027-01-07', '2027-01-10'])
            for (const length of [5, 20, 47, 75, 110, 142, 200])
              for (const targetSec of [null, Math.round(KM[type] * 330)]) {
                const a = answers({ start, days: free, longDay, felt, fitness: f })
                yield { r: race(type, addDays(start, length), { targetSec }), a, type }
              }
}

test('every plan follows the training rules', () => {
  let count = 0
  for (const { r, a, type } of everyone()) {
    count++
    const { plan } = makePlan(r, a)
    const where = JSON.stringify({ r, a })
    const firstFull = plan.weeks.findIndex((w) => w.monday >= a.start)
    const taperFrom = addDays(mondayOf(r.date), -7 * (TAPER[type] - 1))
    let highTotal = a.fitness.weeklyKm ?? 0
    let highLong = a.fitness.longestKm ?? 0
    plan.weeks.forEach((w, i) => {
      // The last normal week is the limit, so lighter weeks do not raise it.
      assert.ok(total(w) <= highTotal + Math.max(highTotal * 0.1, 3) + 0.01, `week grows too fast ${w.name} ${total(w)} after ${highTotal} ${where}`)
      assert.ok(long(w) <= highLong + 2.01, `long run grows too fast ${w.name} ${where}`)
      assert.ok(w.sessions.filter((s) => s.kind === 'pace').length <= 1, `two faster sessions ${where}`)
      if (i >= firstFull && firstFull !== -1) {
        assert.ok(long(w) <= PEAK[type], `long run over the peak ${where}`)
        highTotal = Math.max(highTotal, total(w))
        highLong = Math.max(highLong, long(w))
      }
      if (w.monday >= taperFrom && i > 0) assert.ok(total(w) < Math.max(highTotal, 2.01), `no taper ${where}`)
    })
    const dates = all(plan).map((s) => s.id)
    assert.equal(new Set(dates).size, dates.length, `two runs on one day ${where}`)
    assert.ok(!dates.some((d) => dates.includes(addDays(d, 1)) && dates.includes(addDays(d, 2))), `three in a row ${where}`)
    assert.ok(dates.every((d) => d >= a.start && d <= r.date), `outside the plan ${where}`)
    assert.equal(all(plan).filter((s) => s.kind === 'race').length, 1)
    assert.equal(all(plan).at(-1).id, r.date)
    for (const s of all(plan)) {
      assert.ok(s.kind === 'race' || a.days.includes(weekdayOf(s.id)), `runs on a day that is not free ${where}`)
      assert.ok(s.km >= 1, `too short ${where}`)
    }
  }
  assert.ok(count > 5000)
})

test('reaches the full long run only when there is time', () => {
  const longest = (type, weeks, f) =>
    makePlan(race(type, addDays('2027-01-10', weeks * 7)), answers({ fitness: { ...answers().fitness, ...f } })).longestKm
  assert.equal(longest('5k', 8), 8)
  assert.equal(longest('10k', 10), 12)
  assert.equal(longest('half', 14), 18)
  assert.equal(longest('marathon', 30), 32)
  assert.ok(longest('marathon', 8) < 20)
})

test('has a lighter week about every fourth week', () => {
  const { plan } = makePlan(race('marathon', '2027-06-27'), answers())
  const build = plan.weeks.slice(0, -3)
  const lighter = build.map((w, i) => i > 0 && total(w) < total(build[i - 1]) * 0.85)
  assert.deepEqual(lighter.flatMap((yes, i) => (yes ? [i + 1] : [])).slice(0, 4), [4, 8, 12, 16])
})

test('the very longest runs do not come in consecutive weeks', () => {
  const { plan } = makePlan(race('marathon', '2027-09-26'), answers())
  const longs = plan.weeks.map(long)
  assert.ok(longs.filter((km) => km === 32).length >= 2)
  // The last build week may follow another long one, but only once.
  const pairs = longs.filter((km, i) => km === 32 && longs[i + 1] === 32).length
  assert.ok(pairs <= 1, longs.join(' '))
})

test('tapers for the right number of weeks', () => {
  for (const [type, weeks] of Object.entries(TAPER)) {
    const { plan } = makePlan(race(type, '2027-07-04'), answers())
    const totals = plan.weeks.map(total)
    const peak = Math.max(...totals)
    totals.slice(-weeks).forEach((t) => assert.ok(t <= peak * 0.8, `${type} ${t} of ${peak}`))
    assert.ok(totals.at(-weeks - 1) > peak * 0.8, `${type} tapers too early`)
  }
  // A Tuesday race gets its rest the week before as well.
  const { plan } = makePlan(race('10k', '2027-04-06'), answers())
  assert.ok(total(plan.weeks.at(-2)) < total(plan.weeks.at(-3)))
})

test('long runs are easy, and there is a rest day before the race', () => {
  const { plan } = makePlan(race('half', '2027-04-25', { targetSec: 7100 }), answers())
  for (const w of plan.weeks.slice(0, -1)) {
    assert.equal(training(w).find((s) => s.km === long(w)).kind, 'easy')
  }
  assert.ok(!all(plan).some((s) => s.id === '2027-04-24'))
  assert.ok(all(plan).some((s) => s.kind === 'pace' && s.text.includes(`at 5:37`)))
})

test('an injury or an unknown pace means no faster sessions', () => {
  const r = race('half', '2027-05-30')
  const fast = (a) => all(makePlan(r, a).plan).filter((s) => s.kind === 'pace').length
  assert.ok(fast(answers()) > 5)
  assert.equal(fast(answers({ injury: true })), 0)
  assert.equal(fast(answers({ fitness: { ...answers().fitness, halfPace: null } })), 0)
})

test('a hard longest run starts lower than an easy one', () => {
  const first = (felt) => long(makePlan(race('half', '2027-05-30'), answers({ felt })).plan.weeks[0])
  assert.deepEqual([first('hard'), first('ok'), first('easy')], [8, 10, 12])
})

test('chooses spread-out days and always the long run day', () => {
  assert.deepEqual(chooseDays([0, 1, 2, 3, 4, 5, 6], 6, 2).length, 2)
  assert.ok(chooseDays([0, 1, 2, 3, 4, 5, 6], 6, 3).includes(6))
  assert.deepEqual(chooseDays([4, 5, 6], 6, 3), [4, 6]) // never three in a row
  assert.equal(chooseDays([0, 5, 6], 6, 3).length, 2) // Saturday, Sunday, Monday is three in a row
  assert.equal(chooseDays([0, 1, 2, 3, 4, 5, 6], 6, 6).length < 6, true)
})

test('accepts realistic goals', () => {
  const now = predictTime(340 * 21.0975, 21.0975, 21.0975)
  const good = assess(race('half', '2027-05-30', { targetSec: Math.round(now * 0.97) }), answers())
  assert.deepEqual([good.problems, good.laterDate, good.easierTarget], [[], null, null])
})

test('explains an unrealistic target and offers ways out that work', () => {
  const r = race('half', '2027-04-11', { targetSec: 6650 })
  const result = assess(r, answers())
  assert.equal(result.problems.length, 1)
  assert.match(result.problems[0], /bigger improvement/)
  assert.ok(result.easierTarget > 6650)
  assert.deepEqual(assess({ ...r, targetSec: result.easierTarget }, answers()).problems, [])
  assert.ok(result.laterDate > r.date)
  assert.deepEqual(assess({ ...r, date: result.laterDate }, answers()).problems, [])
  // More than 8% is never offered through a later date.
  assert.equal(assess({ ...r, targetSec: 5400 }, answers()).laterDate, null)
})

test('explains a date that is too soon, without adding training', () => {
  const r = race('marathon', '2027-03-07')
  const result = assess(r, answers())
  assert.match(result.problems[0], /not enough time/)
  assert.deepEqual(result.plan, makePlan(r, answers()).plan)
  assert.deepEqual(assess({ ...r, date: result.laterDate }, answers()).problems, [])
})

test('an earlier race replaces the long run and the faster session', () => {
  const ten = race('10k', '2027-02-28', { id: 'ten', name: 'Park 10k' })
  const { plan, notes } = makePlan(race('half', '2027-05-30'), answers(), [ten])
  const week = plan.weeks.find((w) => w.monday === '2027-02-22')
  const run = week.sessions.find((s) => s.id === '2027-02-28')
  assert.deepEqual([run.text, run.km, run.kind], ['Park 10k as a training run', 10, 'pace'])
  assert.equal(week.sessions.filter((s) => s.kind === 'pace').length, 1)
  assert.ok(!week.sessions.some((s) => s.id === '2027-02-27'))
  assert.deepEqual(notes, [])
  const tooLong = makePlan(race('marathon', '2027-08-01'), answers(), [race('half', '2027-01-17', { id: 'h', name: 'Early half' })])
  assert.match(tooLong.notes[0], /Early half is longer than/)
})

test('reads fitness from runs, and says when it is not known', () => {
  const now = new Date('2027-01-06T12:00:00')
  const run = (when, km, min) => ({ id: when, start: new Date(when).getTime(), durationSec: min * 60, distanceKm: km, avgHeartRate: null })
  const f = readFitness([run('2026-12-13T09:00', 10, 55), run('2026-12-27T09:00', 6, 36), run('2026-12-30T09:00', 4, 18), run('2026-09-01T09:00', 10, 40)], now)
  assert.equal(f.weeklyKm, 5) // 14 Dec to 3 Jan plus 7 Dec: 20 km in 4 weeks
  assert.equal(f.runsPerWeek, 0.75)
  assert.equal(f.longestKm, 10)
  // The 4 km run is too short to use, and September is too long ago.
  assert.equal(Math.round(f.halfPace), Math.round(predictTime(3300, 10, 21.0975) / 21.0975))
  assert.deepEqual(readFitness([], now), { weeklyKm: null, runsPerWeek: null, longestKm: null, halfPace: null })
})

test('easy pace is 65 to 100 seconds slower', () => {
  assert.equal(easyPaceFor(338), '6:43–7:18')
})

test('offers a safe date even when the target is out of reach', () => {
  const r = race('marathon', '2027-03-07', { targetSec: 9000 })
  const result = assess(r, answers())
  assert.deepEqual([result.problems.length, result.tooSoon], [2, true])
  assert.equal(assess({ ...r, date: result.laterDate }, answers()).tooSoon, false)
  assert.deepEqual(assess({ ...r, date: result.laterDate, targetSec: null }, answers()).problems, [])
})
