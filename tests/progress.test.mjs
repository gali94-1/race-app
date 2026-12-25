import assert from 'node:assert/strict'
import test from 'node:test'
import { FIRST_RACE } from '../src/lib/firstRace.ts'
import { blankRecord, buildSessions, confirmRun } from '../src/lib/plan.ts'
import { outcomeOf, progressOf } from '../src/lib/progress.ts'
import { putRace } from '../src/lib/races.ts'

const ids = FIRST_RACE.plan.weeks.flatMap((w) => w.sessions).map((s) => s.id)
const RACE = '2027-01-31'
const training = ids.filter((id) => id !== RACE)
const record = (id, status, changes) => ({ ...blankRecord(FIRST_RACE.id, id), status, ...changes })
const done = (...list) => list.map((id) => record(id, 'done'))
const progress = (records, race = FIRST_RACE) => progressOf(race, buildSessions(race, records))
const percent = (records) => progress(records).percent

test('counts completed distance out of all planned distance, race included', () => {
  const start = progress([])
  assert.equal(start.percent, 0)
  // 8 + 19 + 22 + 25 + 18 + 4 km of training, plus the race.
  assert.equal(start.totalKm.toFixed(4), '117.0975')
  const some = progress(done('2026-12-27', '2027-01-03'))
  assert.deepEqual([some.doneKm, some.percent], [20, 17]) // 17.08%
})

test('running further than planned does not add anything', () => {
  const run = confirmRun(blankRecord(FIRST_RACE.id, '2026-12-27'), 'a 30 km run')
  assert.equal(progress([run]).doneKm, 8)
})

test('skipped sessions leave the total', () => {
  const { totalKm, percent } = progress([...done('2026-12-27'), record('2027-01-03', 'skipped')])
  assert.equal(totalKm.toFixed(4), '105.0975')
  assert.equal(percent, 7)
})

test('stops at 99% until the race is finished, then shows 100%', () => {
  // Nearly everything is done, and the race is tiny.
  const tiny = { ...FIRST_RACE, distanceKm: 0.1 }
  assert.equal(progress(done(...training), tiny).percent, 99)
  assert.equal(percent(done(...training)), 81)
  assert.equal(percent(done(...ids)), 100)
  // Finishing counts even if some training was never recorded.
  assert.equal(percent(done(RACE)), 100)
})

test('missing the race never shows 100%', () => {
  const missed = [...done(...training), record(RACE, 'skipped')]
  assert.equal(percent(missed), 99)
  assert.equal(outcomeOf(buildSessions(FIRST_RACE, missed)), 'missed')
  assert.equal(percent(ids.map((id) => record(id, 'skipped'))), 0)
})

test('undoing the race takes 100% away again', () => {
  const sessions = (status) => buildSessions(FIRST_RACE, [record(RACE, status)])
  assert.deepEqual(['done', 'planned'].map((s) => outcomeOf(sessions(s))), ['completed', null])
  assert.equal(percent([record(RACE, 'planned')]), 0)
})

test("uses the race's own distance, and has no bar without a plan", () => {
  assert.equal(progress([], { ...FIRST_RACE, distanceKm: 10 }).totalKm, 106)
  assert.equal(progress([], { ...FIRST_RACE, plan: null }), null)
})

test('a new race becomes active once the current one is finished', () => {
  const next = { ...FIRST_RACE, id: 'next', date: '2027-06-01', active: false, plan: null }
  const active = (finished) => putRace([FIRST_RACE], next, RACE, finished).find((r) => r.active).id
  assert.equal(active([]), FIRST_RACE.id)
  assert.equal(active([FIRST_RACE.id]), 'next')
})
