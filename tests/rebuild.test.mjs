process.env.TZ = 'Europe/London'

import assert from 'node:assert/strict'
import test from 'node:test'
import { makeBackup, parseBackup } from '../src/lib/backup.ts'
import { FIRST_RACE } from '../src/lib/firstRace.ts'
import { addDays, blankRecord, buildSessions } from '../src/lib/plan.ts'
import { makePlan } from '../src/lib/planner.ts'
import { rebuildPlan } from '../src/lib/rebuild.ts'

const today = '2027-01-07'
const later = { ...FIRST_RACE, date: '2027-03-14' }
const answers = {
  start: today, days: [2, 5, 6], longDay: 6, felt: 'ok', injury: false,
  fitness: { weeklyKm: 19, runsPerWeek: 3, longestKm: 12, halfPace: 345 },
}
const record = (id, changes) => ({ ...blankRecord(FIRST_RACE.id, id), ...changes })
const records = [
  record('2026-12-27', { status: 'done', effort: 6, pain: false, notes: 'Good', runId: 'a' }),
  record('2027-01-03', { status: 'skipped' }),
  record('2027-01-10', { date: '2027-01-09' }), // moved, still to do
  record('2027-01-16', { notes: 'Run with Sam' }), // future, but has a note
]
const change = (r = later, recs = records) => rebuildPlan(r, recs, makePlan(r, answers).plan, today)
const ids = (plan) => plan.weeks.flatMap((w) => w.sessions)

test('keeps everything in the past, done, skipped or with notes', () => {
  const { plan, records: after, kept } = change()
  assert.deepEqual(kept.map((s) => s.id), ['2026-12-27', '2026-12-30', '2027-01-02', '2027-01-03', '2027-01-06', '2027-01-16'])
  const old = buildSessions(FIRST_RACE, records)
  const now = buildSessions({ ...later, plan }, after)
  for (const s of kept) assert.deepEqual(now.find((n) => n.id === s.id), old.find((o) => o.id === s.id))
  assert.deepEqual(after.map((r) => r.id), ['2026-12-27', '2027-01-03', '2027-01-16'])
})

test('replaces only future sessions, and says what changes', () => {
  const { removed, added, same, plan } = change()
  assert.ok([...added, ...same].every((s) => s.id.slice(0, 10) >= today))
  assert.ok(removed.every((s) => s.record.date >= today))
  assert.ok(removed.some((s) => s.id === '2027-01-31' && s.kind === 'race'))
  const races = ids(plan).filter((s) => s.kind === 'race')
  assert.deepEqual(races.map((s) => s.id), ['2027-03-14'])
  // The original is not changed by making a preview.
  assert.equal(FIRST_RACE.plan.weeks.length, 6)
})

test('never puts two runs on a day or three days in a row', () => {
  for (const recs of [records, [record('2027-01-06', { date: '2027-01-08', status: 'done' }), record('2027-01-10', { date: '2027-01-09', status: 'done' })]]) {
    const { plan, records: after } = change(later, recs)
    const days = buildSessions({ ...later, plan }, after).map((s) => s.record.date)
    assert.equal(new Set(days).size, days.length)
    assert.ok(!days.some((d) => d >= today && days.includes(addDays(d, 1)) && days.includes(addDays(d, 2))))
  }
})

test('a new session gets its own id when a kept one already has that date', () => {
  // The 9 January run was done early, on the 5th, so the 9th is free again.
  const recs = [record('2027-01-09', { date: '2027-01-05', status: 'done', notes: 'Early' })]
  const { plan, records: after } = change(later, recs)
  const all = ids(plan)
  assert.equal(new Set(all.map((s) => s.id)).size, all.length)
  const fresh = buildSessions({ ...later, plan }, after).find((s) => s.id === '2027-01-09#2')
  assert.deepEqual([fresh.record.date, fresh.record.status, fresh.record.notes], ['2027-01-09', 'planned', ''])
  const saved = { runs: [], races: [{ ...later, plan }], records: after }
  const { races } = parseBackup(JSON.stringify(makeBackup(saved, new Date())))
  assert.deepEqual(races, saved.races)
})

test('week names carry on, with one race week', () => {
  const names = change().plan.weeks.map((w) => w.name)
  assert.deepEqual(names.slice(0, 5), ['This weekend', 'Week 1', 'Week 2', 'Week 3', 'Week 4'])
  assert.equal(names.at(-1), 'Race week')
  assert.equal(names.filter((n) => n === 'Race week').length, 1)
  assert.equal(new Set(names).size, names.length)
})

test('rebuilding with the same answers changes nothing', () => {
  const plan = makePlan(later, answers).plan
  const again = rebuildPlan({ ...later, plan }, [], plan, today)
  assert.deepEqual([again.removed, again.added], [[], []])
  assert.equal(again.same.length, ids(plan).length)
})
