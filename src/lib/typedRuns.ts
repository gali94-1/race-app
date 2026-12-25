import { toDay } from './plan.ts'
import type { Run, SessionRecord } from './types.ts'

/*
 * Runs you type in when you record a session. They are saved with the imported
 * runs, so they count everywhere. Their id shows where they came from, and stays
 * the same when you correct them.
 */

const PREFIX = 'typed:'

export const isTyped = (runId: string | null) => runId !== null && runId.startsWith(PREFIX)

export interface RunDetails {
  start: number
  durationSec: number
  distanceKm: number
  avgHeartRate: number | null
}

/** What is in the boxes. Empty boxes are empty text. */
export interface RunFields {
  /** Time of day, as HH:MM. */
  startTime: string
  time: string[]
  distance: string
  heartRate: string
}

/**
 * The date a typed run goes on. If you do a session before its planned date, that
 * is today, because a run cannot be in the future.
 */
export function typedRunDay(record: SessionRecord, existing: Run | null, now: Date): string {
  if (existing) return toDay(existing.start)
  const today = toDay(now)
  return record.date < today ? record.date : today
}

/** Checks the boxes. No time taken means there is no run to save, which is fine. */
export function readFields(
  { startTime, time, distance, heartRate }: RunFields,
  day: string,
  now: Date,
): {
  details: RunDetails | null
  problem: string
} {
  const none = (problem: string) => ({ details: null, problem })
  const [hours, minutes, seconds] = time.map(Number)
  const durationSec = hours * 3600 + minutes * 60 + seconds
  const avgHeartRate = heartRate === '' ? null : Number(heartRate)
  if (!(durationSec > 0)) {
    return none(avgHeartRate === null ? '' : 'Add your time too, so your heart rate can be saved.')
  }
  if (!startTime) return none('Add the time you started.')
  const start = new Date(`${day}T${startTime}`).getTime()
  if (start > now.getTime()) return none('That start time is still to come. Check it.')
  const distanceKm = Number(distance)
  if (!(distanceKm > 0)) return none('Add the distance, so this run can join your last 10 runs.')
  const pace = durationSec / distanceKm
  if (pace < 120 || pace > 1800) return none('That pace looks wrong. Check the time and distance.')
  if (avgHeartRate !== null && !(avgHeartRate >= 30 && avgHeartRate <= 250)) {
    return none('Check the heart rate. It should be between 30 and 250.')
  }
  return { details: { start, durationSec, distanceKm, avgHeartRate }, problem: '' }
}

/** Makes the run for a session. Correcting it later replaces the same run. */
export const makeTypedRun = (record: SessionRecord, details: RunDetails): Run => ({
  id: `${PREFIX}${record.raceId}/${record.id}`,
  ...details,
})

/**
 * The runs to show and count. A typed run is left out while an imported run could
 * be the same one, so nothing is counted twice before you have answered.
 */
export function countedRuns(runs: Run[], records: SessionRecord[]): Run[] {
  const recordFor = new Map(records.filter((r) => isTyped(r.runId)).map((r) => [r.runId, r]))
  const linked = new Set(records.map((r) => r.runId))
  const imported = runs.filter((r) => !isTyped(r.id))
  return runs.filter((run) => {
    if (!isTyped(run.id)) return true
    const record = recordFor.get(run.id)
    const day = toDay(run.start)
    if (record) {
      return !imported.some(
        (r) =>
          (toDay(r.start) === record.date || toDay(r.start) === day) &&
          !linked.has(r.id) &&
          !record.rejectedRunIds.includes(r.id),
      )
    }
    // Its race was deleted, so there is nobody to ask. Compare the distances instead.
    return !imported.some(
      (r) =>
        toDay(r.start) === day &&
        r.distanceKm !== null &&
        Math.abs(r.distanceKm - run.distanceKm!) <= r.distanceKm * 0.15,
    )
  })
}
