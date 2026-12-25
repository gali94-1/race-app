import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { makeZip, steps, xmlEnd, xmlStart } from '../scripts/make-sample.mjs'
import { readRuns } from '../src/lib/importExport.ts'
import { RunScanner } from '../src/lib/runScanner.ts'

const sample = readFileSync(new URL('../sample-data/sample-export.zip', import.meta.url))
const scan = (xml, size = xml.length) => {
  const scanner = new RunScanner()
  for (let i = 0; i < xml.length; i += size) scanner.push(xml.slice(i, i + size))
  return scanner.finish()
}

test('keeps only runs and reads their values', async () => {
  const runs = await readRuns(new Blob([sample]))
  assert.equal(runs.length, 12)
  const byDate = (d) => runs.find((r) => r.start === Date.parse(d))
  const half = byDate('2026-12-06T09:15:00Z')
  assert.deepEqual([half.distanceKm, half.durationSec, half.avgHeartRate], [21.1, 7455, 157.8])
  const miles = byDate('2026-11-01T08:00:00Z')
  assert.equal(miles.distanceKm.toFixed(3), '4.023')
  assert.equal(miles.avgHeartRate, null)
  assert.equal(byDate('2026-11-19T18:20:00Z').distanceKm, null)
})

test('gives the same result however the file is split up', () => {
  const xml = xmlStart + steps(3) + xmlEnd
  const whole = scan(xml)
  assert.equal(whole.length, 12)
  for (const size of [1, 2, 3, 7, 8, 9, 10, 16, 17, 101, 1000]) assert.deepEqual(scan(xml, size), whole)
})

test('handles ">" in names, one-line workouts and partial statistics', () => {
  const base = `<Workout workoutActivityType="HKWorkoutActivityTypeRunning" sourceName="a > b" duration="10" durationUnit="min" startDate="2026-12-01 07:00:00 +0100" endDate="2026-12-01 07:10:00 +0100"`
  assert.equal(scan(`<HealthData>${base}/></HealthData>`)[0].start, Date.parse('2026-12-01T06:00:00Z'))
  const hr = (n) => `<WorkoutStatistics type="HKQuantityTypeIdentifierHeartRate" average="${n}" unit="count/min"/>`
  const xml = `<HealthData>${base}>${hr(150)}<WorkoutActivity uuid="x">${hr(99)}</WorkoutActivity></Workout></HealthData>`
  assert.equal(scan(xml)[0].avgHeartRate, 150)
})

test('explains files it cannot import', async () => {
  await assert.rejects(readRuns(new Blob(['hello'])), /not a readable zip/)
  await assert.rejects(readRuns(new Blob([makeZip({ 'a.txt': 'x' })])), /no Apple Health export/)
  await assert.rejects(readRuns(new Blob([makeZip({ 'export.xml': '<x/>' })])), /does not contain/)
  const cut = (xmlStart + xmlEnd).slice(0, -400)
  await assert.rejects(readRuns(new Blob([makeZip({ 'export.xml': cut })])), /damaged or incomplete/)
})
