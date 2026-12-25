process.env.TZ = 'Europe/London'

import assert from 'node:assert/strict'
import test from 'node:test'
import { makeBackup, parseBackup } from '../src/lib/backup.ts'
import { FIRST_RACE } from '../src/lib/firstRace.ts'
import { blankRecord, buildSessions, confirmRun, matchSuggestions, setStatus, toDay } from '../src/lib/plan.ts'
import { countedRuns, isTyped, makeTypedRun, readFields, typedRunDay } from '../src/lib/typedRuns.ts'

const now = new Date('2026-12-28T10:00:00')
const start = new Date('2026-12-27T07:15:00').getTime()
const details = { start, durationSec: 3120, distanceKm: 8, avgHeartRate: 145 }
const record = (changes) => ({ ...blankRecord(FIRST_RACE.id, '2026-12-27'), status: 'done', ...changes })
const typed = makeTypedRun(record(), details)
const linked = record({ runId: typed.id })
const imported = (id, when, km = 8.1) => ({
  id, start: new Date(when).getTime(), durationSec: 3130, distanceKm: km, avgHeartRate: 146,
})
const ids = (runs) => runs.map((r) => r.id)
const fields = (time, distance = '8', heartRate = '', startTime = '07:15', day = '2026-12-27') =>
  readFields({ startTime, time, distance, heartRate }, day, now)

test('reads start time, time taken, distance and heart rate', () => {
  assert.deepEqual(fields(['', '52', ''], '8', '145'), { details, problem: '' })
  assert.deepEqual(fields(['1', '2', '3']).details.durationSec, 3723)
})

test('no time means no run, and explains anything missing or odd', () => {
  assert.deepEqual(fields(['', '', '']), { details: null, problem: '' })
  assert.match(fields(['', '', ''], '8', '145').problem, /Add your time/)
  assert.match(fields(['', '52', ''], '8', '', '').problem, /time you started/)
  assert.match(fields(['', '52', ''], '8', '', '10:01', '2026-12-28').problem, /still to come/)
  assert.match(fields(['', '52', ''], '').problem, /Add the distance/)
  assert.match(fields(['', '5', '']).problem, /pace looks wrong/)
  assert.match(fields(['', '52', ''], '8', '14').problem, /heart rate/)
})

test('a typed run is on the session date, never in the future', () => {
  assert.ok(isTyped(typed.id))
  assert.equal(typed.start, start)
  assert.equal(typedRunDay(record(), null, now), '2026-12-27')
  assert.equal(typedRunDay({ ...record(), date: '2027-01-02' }, null, now), '2026-12-28')
  // Correcting it later keeps the same run on the same day.
  assert.equal(typedRunDay(record(), typed, new Date('2027-02-01')), '2026-12-27')
  assert.equal(makeTypedRun(record(), { ...details, distanceKm: 8.2 }).id, typed.id)
})

test('an imported run on the same day is offered, and never counted twice', () => {
  const runs = [typed, imported('a', '2026-12-27T09:00')]
  assert.deepEqual(ids(countedRuns(runs, [linked])), ['a'])
  const [match] = matchSuggestions(buildSessions(FIRST_RACE, [linked]), runs)
  assert.equal(match.run.id, 'a')
  // Yes: the session uses the imported run.
  assert.equal(confirmRun(linked, 'a').runId, 'a')
  // No: they are different runs, so both count.
  const no = { ...linked, rejectedRunIds: ['a'] }
  assert.deepEqual(ids(countedRuns(runs, [no])), [typed.id, 'a'])
  assert.deepEqual(matchSuggestions(buildSessions(FIRST_RACE, [no]), runs), [])
})

test('other days and other sessions do not hide a typed run', () => {
  assert.equal(countedRuns([typed, imported('a', '2026-12-28T09:00')], [linked]).length, 2)
  const other = { ...blankRecord('other', '2026-12-27'), status: 'done', runId: 'a' }
  assert.equal(countedRuns([typed, imported('a', '2026-12-27T09:00')], [linked, other]).length, 2)
})

test('a typed run is never suggested as an imported one', () => {
  assert.deepEqual(matchSuggestions(buildSessions(FIRST_RACE, []), [typed]), [])
})

test('after its race is deleted, a typed run stays unless the same run is imported', () => {
  assert.deepEqual(ids(countedRuns([typed], [])), [typed.id])
  assert.deepEqual(ids(countedRuns([typed, imported('a', '2026-12-27T09:00')], [])), ['a'])
  assert.equal(countedRuns([typed, imported('a', '2026-12-27T09:00', 3)], []).length, 2)
})

test('undoing a session lets go of its run, and backups include typed runs', () => {
  assert.equal(setStatus(linked, 'planned').runId, null)
  const saved = { runs: [typed], races: [FIRST_RACE], records: [linked] }
  const { runs, records } = parseBackup(JSON.stringify(makeBackup(saved, now)))
  assert.deepEqual([runs, records], [saved.runs, saved.records])
})
