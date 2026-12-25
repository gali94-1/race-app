process.env.TZ = 'Europe/London'

import assert from 'node:assert/strict'
import test from 'node:test'
import { makeBackup, parseBackup } from '../src/lib/backup.ts'
import {
  WEEKS, blankRecord, buildSessions, checkMove, confirmRun, currentPain, daysBetween,
  matchSuggestions, nextSessions, saveNotes, setStatus, skipSuggestions, toDay,
} from '../src/lib/plan.ts'

const record = (id, changes) => ({ ...blankRecord(id), ...changes })
const plan = (...records) => buildSessions(records)
const find = (sessions, id) => sessions.find((s) => s.id === id)
const run = (id, when) => ({
  id, start: new Date(when).getTime(), durationSec: 3000, distanceKm: 8, avgHeartRate: 140,
})
const targets = (sessions, today) => skipSuggestions(sessions, today).map((s) => s.target.id)

test('the plan is exactly as written', () => {
  const rows = WEEKS.map((w) => [w.name, w.rest?.text ?? '', ...w.sessions.map((s) => `${s.id}: ${s.text}`)])
  assert.deepEqual(rows, [
    ['This weekend', 'Rest', '2026-12-27: 8 km easy'],
    ['Week 1', '', '2026-12-30: 4 km easy', '2027-01-02: 3 km easy', '2027-01-03: 12 km easy'],
    ['Week 2', '', '2027-01-06: 5 km, middle 2 km at 5:38', '2027-01-09: 3 km easy', '2027-01-10: 14 km easy'],
    ['Week 3', '', '2027-01-13: 6 km, middle 3 km at 5:38', '2027-01-16: 3 km easy', '2027-01-17: 16 km, last 3 km at 5:38 if comfortable'],
    ['Week 4', '', '2027-01-20: 5 km, middle 2 km at 5:38', '2027-01-23: 3 km easy', '2027-01-24: 10 km easy'],
    ['Race week', 'rest', '2027-01-27: 4 km, middle 1 km at 5:38', '2027-01-31: race'],
  ])
})

test('sessions fall on Wednesday, Saturday or Sunday, and only Saturdays are optional', () => {
  for (const s of plan()) {
    const weekday = new Date(`${s.id}T12:00`).getDay()
    assert.ok([0, 3, 6].includes(weekday), s.id)
    assert.equal(s.optional, weekday === 6, s.id)
  }
  for (const w of WEEKS) assert.equal(new Date(`${w.monday}T12:00`).getDay(), 1)
})

test('counts calendar days to the race', () => {
  assert.equal(daysBetween('2026-12-25', '2027-01-31'), 37)
  assert.equal(daysBetween('2027-01-31', '2027-01-31'), 0)
  assert.equal(toDay(new Date('2027-01-30T23:59')), '2027-01-30')
})

test("shows today's session, then the next one once it is done", () => {
  const ids = (sessions, today) => nextSessions(sessions, today).map((s) => s.id)
  assert.deepEqual(ids(plan(), '2026-12-25'), ['2026-12-27'])
  assert.deepEqual(ids(plan(), '2026-12-27'), ['2026-12-27'])
  assert.deepEqual(ids(plan(record('2026-12-27', { status: 'done' })), '2026-12-27'), ['2026-12-30'])
  // A moved session is found on its new date.
  assert.deepEqual(ids(plan(record('2026-12-30', { date: '2026-12-31' })), '2026-12-31'), ['2026-12-30'])
  assert.deepEqual(ids(plan(), '2027-02-01'), [])
})

test('skipping or moving a session never changes any other session', () => {
  const before = plan()
  const skipped = setStatus(find(before, '2027-01-03').record, 'skipped')
  const moved = { ...find(before, '2027-01-06').record, date: '2027-01-07' }
  const after = plan(skipped, moved)
  for (const s of before) {
    const now = find(after, s.id)
    assert.equal(now.text, s.text)
    if (!['2027-01-03', '2027-01-06'].includes(s.id)) assert.deepEqual(now, s)
  }
})

test('warns when a move puts two sessions on one day', () => {
  const same = (sessions) => checkMove(sessions, '2026-12-30', '2027-01-03').sameDay.map((s) => s.id)
  assert.deepEqual(same(plan()), ['2027-01-03'])
  assert.deepEqual(same(plan(record('2027-01-03', { status: 'skipped' }))), [])
})

test('warns when a move makes three running days in a row', () => {
  const row = (id, date, ...records) => checkMove(plan(...records), id, date).daysInARow
  const three = ['2027-01-08', '2027-01-09', '2027-01-10']
  assert.deepEqual(row('2027-01-06', '2027-01-08'), three) // before the weekend
  assert.deepEqual(row('2027-01-13', '2027-01-11'), ['2027-01-09', '2027-01-10', '2027-01-11']) // after it
  assert.deepEqual(row('2027-01-06', '2027-01-07'), []) // a rest day in between
  assert.deepEqual(row('2027-01-06', '2027-01-08', record('2027-01-09', { status: 'skipped' })), [])
  // Leaving its old date breaks up the row.
  assert.deepEqual(row('2027-01-09', '2027-01-11'), [])
})

test('suggests skipping the next optional run after pain or a hard easy run', () => {
  const today = '2027-01-03'
  const after = (id, changes) => targets(plan(record(id, { status: 'done', ...changes })), today)
  assert.deepEqual(after('2027-01-03', { effort: 8 }), ['2027-01-09'])
  assert.deepEqual(after('2027-01-03', { effort: 7 }), [])
  assert.deepEqual(after('2027-01-03', { pain: true }), ['2027-01-09'])
  assert.deepEqual(after('2027-01-03', { pain: false, effort: 3 }), [])
  assert.deepEqual(after('2027-01-06', { effort: 9 }), []) // not an easy run
  assert.deepEqual(after('2027-01-06', { effort: 9, pain: true }), ['2027-01-09'])
  // Pain can be the reason for skipping.
  assert.deepEqual(targets(plan(record('2027-01-03', { status: 'skipped', pain: true })), today), ['2027-01-09'])
})

test('makes one suggestion per run, and does not reach for a later one', () => {
  const hard = { status: 'done', effort: 9 }
  const both = plan(record('2026-12-30', hard), record('2026-12-27', hard))
  const [only, ...rest] = skipSuggestions(both, '2026-12-30')
  assert.equal(only.target.id, '2027-01-02')
  assert.equal(only.because.length, 2)
  assert.equal(rest.length, 0)

  const skipped = record('2027-01-02', { status: 'skipped' })
  assert.deepEqual(targets(plan(record('2026-12-30', hard), skipped), '2026-12-30'), [])
  assert.deepEqual(targets(plan(record('2026-12-30', hard)), '2027-01-04'), []) // already past
  assert.deepEqual(targets(plan(record('2027-01-24', hard)), '2027-01-24'), []) // none left
  assert.deepEqual(targets(plan(record('2026-12-30', { ...hard, skipAnswered: true })), '2026-12-30'), [])
})

test('a suggestion is only a suggestion, and is asked again only for a new reason', () => {
  const sessions = plan(record('2026-12-30', { status: 'done' }))
  const saved = saveNotes(find(sessions, '2026-12-30'), { effort: 8, pain: false, notes: '' })
  const after = plan(saved)
  assert.deepEqual(targets(after, '2026-12-30'), ['2027-01-02'])
  assert.equal(find(after, '2027-01-02').record.status, 'planned')

  const kept = find(plan({ ...saved, skipAnswered: true }), '2026-12-30')
  assert.equal(saveNotes(kept, { effort: 8, pain: false, notes: 'typo' }).skipAnswered, true)
  const eased = saveNotes(kept, { effort: 5, pain: false, notes: '' })
  assert.equal(eased.skipAnswered, false)
})

test('pain advice stays until a later session is recorded without pain', () => {
  const sore = record('2026-12-30', { status: 'done', pain: true })
  assert.equal(currentPain(plan(sore))?.id, '2026-12-30')
  assert.equal(currentPain(plan(sore, record('2027-01-02', { status: 'skipped' })))?.id, '2026-12-30')
  assert.equal(currentPain(plan(sore, record('2027-01-03', { status: 'done', pain: false }))), null)
  assert.equal(currentPain(plan()), null)
})

test('suggests imported runs on the same date, and only links them when confirmed', () => {
  const runs = [run('a', '2026-12-27T23:30'), run('b', '2026-12-28T00:10')]
  const matches = (sessions) => matchSuggestions(sessions, runs).map((m) => [m.session.id, m.run.id])
  assert.deepEqual(matches(plan()), [['2026-12-27', 'a']])
  assert.equal(find(plan(), '2026-12-27').record.runId, null)
  assert.deepEqual(matches(plan(record('2026-12-27', { rejectedRunIds: ['a'] }))), [])
  assert.deepEqual(matches(plan(record('2026-12-27', { status: 'skipped' }))), [])
  // Follows a session to its new date.
  assert.deepEqual(matches(plan(record('2026-12-27', { date: '2026-12-28' }))), [['2026-12-27', 'b']])

  const confirmed = confirmRun(blankRecord('2026-12-27'), 'a')
  assert.deepEqual([confirmed.status, confirmed.runId], ['done', 'a'])
  assert.deepEqual(matches(plan(confirmed)), [])
  assert.equal(setStatus(confirmed, 'planned').runId, null)
})

test('a backup brings back every run and plan record', () => {
  const runs = [run('a', '2026-12-27T09:00'), { ...run('b', '2026-12-30T09:00'), distanceKm: null }]
  const records = [
    record('2026-12-27', { status: 'done', effort: 8, pain: true, notes: 'Calf “tight” 🏃', runId: 'a', skipAnswered: true }),
    record('2026-12-30', { date: '2026-12-31', rejectedRunIds: ['b'] }),
  ]
  const restored = parseBackup(JSON.stringify(makeBackup(runs, records, new Date('2026-12-31T12:00Z'))))
  assert.deepEqual(restored.runs, runs)
  assert.deepEqual(restored.plan, records)
})

test('refuses files that are not a good backup', () => {
  const good = makeBackup([run('a', '2026-12-27T09:00')], [record('2026-12-27', {})], new Date())
  const bad = (changes) => () => parseBackup(JSON.stringify({ ...good, ...changes }))
  assert.doesNotThrow(bad({}))
  assert.throws(() => parseBackup('{"app":"runn'), /not a backup, or it is damaged/)
  assert.throws(() => parseBackup('[]'), /not a backup from this app/)
  assert.throws(bad({ version: 2 }), /different version/)
  assert.throws(bad({ plan: undefined }), /damaged/)
  assert.throws(bad({ runs: [{ id: 'a' }] }), /damaged/)
  assert.throws(bad({ plan: [record('2026-12-27', { effort: 11 })] }), /damaged/)
  assert.throws(bad({ plan: [record('2026-12-27', { date: 'soon' })] }), /damaged/)
})
