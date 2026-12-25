import assert from 'node:assert/strict'
import test from 'node:test'
import { makeBackup, parseBackup } from '../src/lib/backup.ts'
import { FIRST_RACE, upgradeOldPlan } from '../src/lib/firstRace.ts'
import { formatPace } from '../src/lib/format.ts'
import { blankRecord, buildSessions } from '../src/lib/plan.ts'
import { answerOverlap, cleanLinks, formatTarget, overlappingRace, overlaps, putRace } from '../src/lib/races.ts'

const today = '2026-12-25'
const race = (id, date, changes) => ({
  id, name: id, date, type: '10k', distanceKm: 10, targetSec: null,
  active: false, trainingFor: null, plan: null, ...changes,
})
const active = (races) => races.filter((r) => r.active).map((r) => r.id)
const run = { id: 'a', start: 1798362000000, durationSec: 3000, distanceKm: 8, avgHeartRate: null }

// Exactly what the app saved before it had races. All made up.
const oldRecords = [
  { id: '2026-12-27', date: '2026-12-26', status: 'done', effort: 8, pain: true, notes: 'Calf “tight” 🏃', runId: 'a', rejectedRunIds: ['b'], skipAnswered: true },
  { id: '2027-01-02', date: '2027-01-02', status: 'skipped', effort: null, pain: null, notes: '', runId: null, rejectedRunIds: [], skipAnswered: false },
]
const oldBackup = { app: 'running-app', version: 1, createdAt: '2026-12-27T12:00:00.000Z', runs: [run], plan: oldRecords }

test('the original plan becomes the Half Marathon race', () => {
  const { races, records } = upgradeOldPlan(oldRecords)
  assert.equal(races.length, 1)
  const [half] = races
  assert.deepEqual(
    [half.name, half.date, half.type, formatTarget(half.targetSec), half.active],
    ['Half Marathon', '2027-01-31', 'half', '1:59:00', true],
  )
  assert.equal(formatPace(half.targetSec / half.distanceKm), half.plan.racePace)
  assert.equal(half.plan.easyPace, '6:15–6:50')
  // Every old record is kept exactly, and only gains the race it belongs to.
  assert.deepEqual(records, oldRecords.map((r) => ({ ...r, raceId: half.id })))
  const done = buildSessions(half, records).find((s) => s.id === '2026-12-27')
  assert.deepEqual([done.text, done.record.notes, done.record.effort], ['8 km easy', 'Calf “tight” 🏃', 8])
})

test("each session's distance matches its wording", () => {
  for (const s of FIRST_RACE.plan.weeks.flatMap((w) => w.sessions)) {
    assert.equal(s.km, s.kind === 'race' ? 21.0975 : Number.parseInt(s.text), s.id)
  }
})

test('records belong to one race only, even on the same date', () => {
  const other = { ...FIRST_RACE, id: 'other' }
  const records = [{ ...blankRecord('other', '2026-12-27'), status: 'done' }]
  const status = (r) => buildSessions(r, records)[0].record.status
  assert.deepEqual([status(other), status(FIRST_RACE)], ['done', 'planned'])
})

test('an old backup restores into the Half Marathon race', () => {
  const restored = parseBackup(JSON.stringify(oldBackup))
  assert.deepEqual(restored.runs, [run])
  assert.deepEqual({ races: restored.races, records: restored.records }, upgradeOldPlan(oldRecords))
})

test('a new backup brings back runs, races and records', () => {
  const saved = {
    runs: [run],
    races: [FIRST_RACE, race('later', '2027-05-01', { type: 'custom', distanceKm: 16.1, targetSec: 5400 })],
    records: upgradeOldPlan(oldRecords).records,
  }
  const { runs, races, records } = parseBackup(JSON.stringify(makeBackup(saved, new Date())))
  assert.deepEqual({ runs, races, records }, saved)
})

test('refuses files that are not a good backup', () => {
  const good = makeBackup({ runs: [run], races: [FIRST_RACE], records: upgradeOldPlan(oldRecords).records }, new Date())
  const bad = (changes, from = good) => () => parseBackup(JSON.stringify({ ...from, ...changes }))
  assert.doesNotThrow(bad({}))
  assert.throws(() => parseBackup('{"app":"runn'), /not a backup, or it is damaged/)
  assert.throws(() => parseBackup('[]'), /not a backup from this app/)
  assert.throws(bad({ version: 3 }), /newer version/)
  assert.throws(bad({ runs: [{ id: 'a' }] }), /damaged/)
  assert.throws(bad({ races: undefined }), /damaged/)
  assert.throws(bad({ races: [] }), /damaged/) // records without their race
  assert.throws(bad({ races: [FIRST_RACE, race('b', '2027-05-01', { active: true })] }), /damaged/)
  assert.throws(bad({ races: [{ ...FIRST_RACE, date: 'soon' }] }), /damaged/)
  assert.throws(bad({ plan: undefined }, oldBackup), /damaged/)
  assert.throws(bad({ plan: [{ ...oldRecords[0], effort: 11 }] }, oldBackup), /damaged/)
  assert.throws(bad({ plan: [{ ...oldRecords[0], date: 'soon' }] }, oldBackup), /damaged/)
})

test('a new race is active only when there is nothing else to train for', () => {
  assert.deepEqual(active(putRace([], race('a', '2027-03-01'), today)), ['a'])
  assert.deepEqual(active(putRace([FIRST_RACE], race('a', '2027-03-01'), today)), [FIRST_RACE.id])
  const over = race('over', '2026-11-01', { active: true })
  assert.deepEqual(active(putRace([over], race('a', '2027-03-01'), today)), ['a'])
  assert.deepEqual(active(putRace([], race('a', '2026-11-01'), today)), []) // already past
})

test('finds upcoming races that overlap, the active one first', () => {
  const a = race('a', '2027-03-01')
  assert.equal(overlaps(a, FIRST_RACE, today), true)
  assert.equal(overlaps(a, race('past', '2026-12-24'), today), false)
  assert.equal(overlaps(a, a, today), false)
  // Training for the later race starts after the earlier one is over.
  const later = race('b', '2027-09-01', { plan: { start: '2027-05-01', easyPace: '', racePace: '', weeks: [] } })
  assert.equal(overlaps(a, later, today), false)
  const sooner = race('c', '2027-01-10')
  assert.equal(overlappingRace(a, [a, sooner, FIRST_RACE], today).id, FIRST_RACE.id)
  assert.equal(overlappingRace(a, [a, later], today), null)
})

test('one race is active, and only the earlier race becomes a training run', () => {
  const a = race('a', '2027-04-01')
  const races = answerOverlap([FIRST_RACE, a], a, FIRST_RACE, 'a', true)
  assert.deepEqual(active(races), ['a'])
  assert.deepEqual(races.map((r) => r.trainingFor), ['a', null])
  assert.deepEqual(races[0].plan, FIRST_RACE.plan) // sessions are not changed
  assert.deepEqual(answerOverlap(races, a, FIRST_RACE, 'a', false).map((r) => r.trainingFor), [null, null])
})

test('a training-run link goes when the later race is deleted or moved earlier', () => {
  const early = race('early', '2027-02-01', { trainingFor: 'late' })
  assert.equal(cleanLinks([early])[0].trainingFor, null)
  assert.equal(putRace([early, race('late', '2027-03-01')], race('late', '2027-01-15'), today)[0].trainingFor, null)
  assert.equal(putRace([early, race('late', '2027-03-01')], race('late', '2027-02-02'), today)[0].trainingFor, 'late')
})
