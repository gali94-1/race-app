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
  /** The race whose plan this session belongs to. */
  raceId: string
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

export interface PlannedSession {
  id: string
  text: string
  /** Planned distance, including the race itself. */
  km: number
  kind: 'easy' | 'pace' | 'race'
  optional: boolean
}

export interface PlanWeek {
  name: string
  monday: string
  rest?: { date: string; text: string }
  sessions: PlannedSession[]
}

export interface Plan {
  /** The first date a session can be moved to. */
  start: string
  easyPace: string
  racePace: string
  weeks: PlanWeek[]
  /** The answers a created plan was built from. 0 is Monday. */
  days?: number[]
  longDay?: number
}

export type RaceType = '5k' | '10k' | 'half' | 'marathon' | 'custom'

export interface Race {
  id: string
  name: string
  /** YYYY-MM-DD */
  date: string
  type: RaceType
  distanceKm: number
  /** null means "finish comfortably". */
  targetSec: number | null
  /** Only one race is active. The others are paused. */
  active: boolean
  /** Set when this race is to be a training run for a later one. */
  trainingFor: string | null
  /** null until a plan is made. */
  plan: Plan | null
}

/** Everything the app stores. */
export interface Saved {
  /** Oldest first. */
  runs: Run[]
  races: Race[]
  records: SessionRecord[]
}
