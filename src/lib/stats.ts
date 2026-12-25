import type { Run } from './types.ts'

/*
 * All dashboard calculations. Nothing here touches the screen or the database,
 * so every number can be tested with made-up runs.
 *
 * - Weeks run Monday to Sunday in this device's time zone. A run belongs to the
 *   week it started in.
 * - "Last 30 days" means today and the 29 days before it (same idea for 90).
 * - A run with no distance counts as a run, but is left out of distance and pace.
 */

export interface Week {
  start: Date
  end: Date
  complete: boolean
  runs: number
  /** null when there were runs but none of them recorded a distance. */
  distanceKm: number | null
  /** Runs left out of distanceKm because they have no distance. */
  withoutDistance: number
}

export interface PacedRun {
  run: Run
  secondsPerKm: number
}

export interface Dashboard {
  /** Oldest first. The last one is the current, unfinished week. */
  weeks: Week[]
  lastFourWeeks: {
    start: Date
    end: Date
    averageKm: number | null
    averageRuns: number
    runsByWeek: number[]
    withoutDistance: number
  }
  last30Days: {
    runs: number
    withoutDistance: number
    longest: Run | null
    secondsPerKm: number | null
  }
  last90Days: { fastest: PacedRun | null }
}

type MeasuredRun = Run & { distanceKm: number }

const hasDistance = (run: Run): run is MeasuredRun => run.distanceKm !== null && run.distanceKm > 0
const hasPace = (run: Run): run is MeasuredRun => hasDistance(run) && run.durationSec > 0
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

/** Midnight, a number of days from the given date. Safe when the clocks change. */
function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

function startOfWeek(date: Date): Date {
  return addDays(date, -((date.getDay() + 6) % 7))
}

export function buildDashboard(allRuns: Run[], now: Date): Dashboard {
  const runs = allRuns.filter((run) => run.start <= now.getTime())
  const between = (from: Date, to: Date) =>
    runs.filter((run) => run.start >= from.getTime() && run.start < to.getTime())
  const lastDays = (days: number) => between(addDays(now, 1 - days), addDays(now, 1))

  const thisWeek = startOfWeek(now)
  const weeks = Array.from({ length: 8 }, (_, i): Week => {
    const start = addDays(thisWeek, (i - 7) * 7)
    const inWeek = between(start, addDays(start, 7))
    const measured = inWeek.filter(hasDistance)
    return {
      start,
      end: addDays(start, 6),
      complete: i < 7,
      runs: inWeek.length,
      distanceKm:
        inWeek.length > 0 && measured.length === 0 ? null : sum(measured.map((r) => r.distanceKm)),
      withoutDistance: inWeek.length - measured.length,
    }
  })

  const four = weeks.slice(3, 7)
  const fourRuns = sum(four.map((w) => w.runs))
  const fourWithoutDistance = sum(four.map((w) => w.withoutDistance))

  const month = lastDays(30)
  const monthMeasured = month.filter(hasDistance)
  const monthPaced = month.filter(hasPace)

  let longest: MeasuredRun | null = null
  for (const run of monthMeasured) {
    if (!longest || run.distanceKm > longest.distanceKm) longest = run
  }

  let fastest: PacedRun | null = null
  for (const run of lastDays(90)) {
    if (!hasPace(run) || run.distanceKm < 5) continue
    const secondsPerKm = run.durationSec / run.distanceKm
    if (!fastest || secondsPerKm < fastest.secondsPerKm) fastest = { run, secondsPerKm }
  }

  return {
    weeks,
    lastFourWeeks: {
      start: four[0].start,
      end: four[3].end,
      averageKm:
        fourRuns > 0 && fourWithoutDistance === fourRuns
          ? null
          : sum(four.map((w) => w.distanceKm ?? 0)) / 4,
      averageRuns: fourRuns / 4,
      runsByWeek: four.map((w) => w.runs),
      withoutDistance: fourWithoutDistance,
    },
    last30Days: {
      runs: month.length,
      withoutDistance: month.length - monthMeasured.length,
      longest,
      secondsPerKm: monthPaced.length
        ? sum(monthPaced.map((r) => r.durationSec)) / sum(monthPaced.map((r) => r.distanceKm))
        : null,
    },
    last90Days: { fastest },
  }
}
