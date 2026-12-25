/** One running workout. This is everything the app keeps. */
export interface Run {
  /** Built from the start and end times, so re-importing never duplicates a run. */
  id: string
  /** Start time in milliseconds. */
  start: number
  durationSec: number
  distanceKm: number | null
  avgHeartRate: number | null
}

export type WorkerMessage =
  | { type: 'progress'; fraction: number; runsFound: number }
  | { type: 'done'; found: number; added: number }
  | { type: 'error'; message: string }

/** An error whose message is written for the person using the app. */
export class ImportError extends Error {}
