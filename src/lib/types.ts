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

/** What you have recorded or changed for one planned session. */
export interface SessionRecord {
  /** The session's original date in the plan. */
  id: string
  /** The date it is on now, as YYYY-MM-DD. */
  date: string
  status: 'planned' | 'done' | 'skipped'
  effort: number | null
  pain: boolean | null
  notes: string
  /** The imported run you confirmed as this session. */
  runId: string | null
  /** Imported runs you said are not this session. */
  rejectedRunIds: string[]
  /** True once you have answered the "skip the next optional run?" question. */
  skipAnswered: boolean
}
