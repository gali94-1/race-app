// A time zone where the clocks change, so the week maths is tested properly.
process.env.TZ = 'Europe/London'

import assert from 'node:assert/strict'
import test from 'node:test'
import { formatPace } from '../src/lib/format.ts'
import { buildDashboard } from '../src/lib/stats.ts'

/** A made-up run. at('2026-12-09 07:00') is local time. */
const at = (text) => new Date(text.replace(' ', 'T')).getTime()
const run = (when, distanceKm, minutes = 30) => ({
  id: when, start: at(when), durationSec: minutes * 60, distanceKm, avgHeartRate: null,
})
const day = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`

// Wednesday. This week is 7-13 Dec; the last 4 complete weeks are 9 Nov-6 Dec.
const now = new Date('2026-12-09T12:00:00')
const build = (runs) => buildDashboard(runs, now)

test('weeks go Monday to Sunday, include empty ones, and only the last is incomplete', () => {
  const { weeks } = build([
    run('2026-12-06 23:59', 4), // Sunday night
    run('2026-12-07 00:00', 6), // Monday midnight
    run('2026-12-08 07:00', 5),
    run('2026-10-19 00:00', 3), // first moment of the oldest week
    run('2026-10-18 23:59', 99), // too old
  ])
  assert.equal(weeks.length, 8)
  assert.deepEqual(weeks.map((w) => w.distanceKm), [3, 0, 0, 0, 0, 0, 4, 11])
  assert.deepEqual(weeks.map((w) => w.complete), [true, true, true, true, true, true, true, false])
  assert.equal(day(weeks[0].start), '2026-10-19')
  assert.equal(day(weeks[7].start), '2026-12-7')
  assert.equal(day(weeks[7].end), '2026-12-13')
})

test('weeks stay correct when the clocks change', () => {
  // UK clocks went back on Sunday 25 October 2026.
  const { weeks } = build([run('2026-10-25 23:30', 7), run('2026-10-26 00:10', 8)])
  assert.deepEqual(weeks.slice(0, 2).map((w) => w.distanceKm), [7, 8])
  assert.ok(weeks.every((w) => w.start.getDay() === 1 && w.start.getHours() === 0))
})

test('on a Sunday the current week is still the one that began on Monday', () => {
  const { weeks } = buildDashboard([run('2026-12-07 07:00', 5)], new Date('2026-12-13T20:00:00'))
  assert.equal(weeks[7].distanceKm, 5)
})

test('4-week averages use complete weeks only and count empty weeks as zero', () => {
  const { lastFourWeeks: four } = build([
    run('2026-11-08 09:00', 50), // the week before
    run('2026-11-09 09:00', 10),
    run('2026-11-11 09:00', 6),
    run('2026-12-06 09:00', 20),
    run('2026-12-08 09:00', 40), // this week
  ])
  assert.equal(four.averageKm, 9)
  assert.equal(four.averageRuns, 0.75)
  assert.deepEqual(four.runsByWeek, [2, 0, 0, 1])
  assert.deepEqual([day(four.start), day(four.end)], ['2026-11-9', '2026-12-6'])
})

test('longest run looks at today and the 29 days before', () => {
  const { last30Days } = build([
    run('2026-11-09 23:59', 42), // 30 days ago: outside
    run('2026-11-10 00:00', 15), // 29 days ago: inside
    run('2026-12-09 07:00', 8),
  ])
  assert.equal(last30Days.longest.id, '2026-11-10 00:00')
  assert.equal(last30Days.runs, 2)
})

test('average pace is total time divided by total distance', () => {
  // 90 min over 15 km = 6:00. Averaging the two paces would wrongly give 6:30.
  const { last30Days } = build([run('2026-12-01 07:00', 10, 50), run('2026-12-02 07:00', 5, 40)])
  assert.equal(last30Days.secondsPerKm, 360)
})

test('fastest pace needs 5 km or more within 90 days', () => {
  const { last90Days } = build([
    run('2026-12-01 07:00', 4.99, 15), // too short
    run('2026-09-10 23:59', 10, 35), // 90 days ago: outside
    run('2026-09-11 00:00', 5, 25), // 89 days ago: inside
    run('2026-12-02 07:00', 12, 66),
  ])
  assert.equal(last90Days.fastest.run.id, '2026-09-11 00:00')
  assert.equal(last90Days.fastest.secondsPerKm, 300)
})

test('runs without a distance count as runs but not towards distance or pace', () => {
  const result = build([
    run('2026-12-01 07:00', 10, 60),
    run('2026-12-02 07:00', null, 500),
    run('2026-11-10 07:00', null),
  ])
  assert.deepEqual(result.lastFourWeeks.runsByWeek, [1, 0, 0, 2])
  assert.equal(result.lastFourWeeks.averageKm, 2.5)
  assert.equal(result.lastFourWeeks.withoutDistance, 2)
  assert.equal(result.weeks[3].distanceKm, null) // unknown, not zero
  assert.equal(result.weeks[6].distanceKm, 10)
  assert.equal(result.weeks[6].withoutDistance, 1)
  assert.equal(result.last30Days.secondsPerKm, 360)
  assert.equal(result.last30Days.withoutDistance, 2)
})

test('gives "no data" instead of a made-up number', () => {
  const none = build([])
  assert.deepEqual(none.weeks.map((w) => w.distanceKm), Array(8).fill(0))
  assert.equal(none.last30Days.longest, null)
  assert.equal(none.last30Days.secondsPerKm, null)
  assert.equal(none.last90Days.fastest, null)

  const noDistance = build([run('2026-12-01 07:00', null)])
  assert.equal(noDistance.lastFourWeeks.averageKm, null)
  assert.equal(noDistance.last30Days.longest, null)
  assert.equal(noDistance.last30Days.secondsPerKm, null)
})

test('ignores runs dated in the future', () => {
  assert.equal(build([run('2026-12-10 07:00', 9)]).weeks[7].runs, 0)
})

test('shows pace as minutes and seconds', () => {
  assert.equal(formatPace(330), '5:30')
  assert.equal(formatPace(359.7), '6:00')
  assert.equal(formatPace(245), '4:05')
})
