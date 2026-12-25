import { buildDashboard } from './stats.ts'
import type { Run } from './types.ts'

export const HALF_KM = 21.0975

/** Where training starts from. null means "not known". */
export interface Fitness {
  weeklyKm: number | null
  runsPerWeek: number | null
  longestKm: number | null
  /** Estimated current half marathon pace, in seconds per km. */
  halfPace: number | null
}

/**
 * Predicts a time for one distance from a time over another (Riegel's formula):
 * pace slows a little as the distance grows.
 */
export const predictTime = (seconds: number, fromKm: number, toKm: number) =>
  seconds * (toKm / fromKm) ** 1.06

/** Reads current fitness from imported runs. Uses the same windows as the dashboard. */
export function readFitness(runs: Run[], now: Date): Fitness {
  const { lastFourWeeks, last30Days } = buildDashboard(runs, now)
  const since = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 89).getTime()
  const paces = runs
    .filter((r) => r.start >= since && r.start <= now.getTime() && r.durationSec > 0)
    .filter((r) => r.distanceKm !== null && r.distanceKm >= 5)
    .map((r) => predictTime(r.durationSec, r.distanceKm!, HALF_KM) / HALF_KM)
  const recent = lastFourWeeks.averageRuns > 0
  return {
    weeklyKm: recent ? lastFourWeeks.averageKm : null,
    runsPerWeek: recent ? lastFourWeeks.averageRuns : null,
    longestKm: last30Days.longest?.distanceKm ?? null,
    halfPace: paces.length ? Math.min(...paces) : null,
  }
}
