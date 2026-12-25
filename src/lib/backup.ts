import { upgradeOldPlan, type OldRecord } from './firstRace.ts'
import type { Plan, PlannedSession, PlanWeek, Race, Run, Saved, SessionRecord } from './types.ts'

/* Turns everything the app stores into one file, and checks a file before restoring it. */

/** `app` is the app's original name. It stays the same so old backups are recognised. */
export interface Backup extends Saved {
  app: 'running-app'
  version: 2
  createdAt: string
}

export class BackupError extends Error {}

export function makeBackup({ runs, races, records }: Saved, now: Date): Backup {
  return { app: 'running-app', version: 2, createdAt: now.toISOString(), runs, races, records }
}

type Fields = Record<string, unknown>

const isObject = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isNumberOrNull = (v: unknown) => v === null || isNumber(v)
const isDay = (v: unknown) =>
  typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v))

const isSessionId = (v: unknown) =>
  typeof v === 'string' && /^.{10}(#\d+)?$/.test(v) && isDay(v.slice(0, 10))

const isRun = (v: unknown): v is Run =>
  isObject(v) &&
  typeof v.id === 'string' &&
  isNumber(v.start) &&
  isNumber(v.durationSec) &&
  isNumberOrNull(v.distanceKm) &&
  isNumberOrNull(v.avgHeartRate)

const isOldRecord = (v: unknown): v is OldRecord =>
  isObject(v) &&
  isSessionId(v.id) &&
  isDay(v.date) &&
  ['planned', 'done', 'skipped'].includes(v.status as string) &&
  (v.effort === null || (Number.isInteger(v.effort) && Number(v.effort) >= 1 && Number(v.effort) <= 10)) &&
  (v.pain === null || typeof v.pain === 'boolean') &&
  typeof v.notes === 'string' &&
  (v.runId === null || typeof v.runId === 'string') &&
  Array.isArray(v.rejectedRunIds) &&
  v.rejectedRunIds.every((id) => typeof id === 'string') &&
  typeof v.skipAnswered === 'boolean'

const isRecord = (v: unknown): v is SessionRecord =>
  isOldRecord(v) && 'raceId' in v && typeof v.raceId === 'string'

const isPositive = (v: unknown) => isNumber(v) && v > 0
const isListOf = <T>(v: unknown, check: (item: unknown) => item is T): v is T[] =>
  Array.isArray(v) && v.every(check)

const isSession = (v: unknown): v is PlannedSession =>
  isObject(v) &&
  isSessionId(v.id) &&
  typeof v.text === 'string' &&
  isPositive(v.km) &&
  ['easy', 'pace', 'race'].includes(v.kind as string) &&
  typeof v.optional === 'boolean'

const isWeek = (v: unknown): v is PlanWeek =>
  isObject(v) &&
  typeof v.name === 'string' &&
  isDay(v.monday) &&
  (v.rest === undefined || (isObject(v.rest) && isDay(v.rest.date) && typeof v.rest.text === 'string')) &&
  isListOf(v.sessions, isSession)

const isWeekday = (v: unknown) => Number.isInteger(v) && Number(v) >= 0 && Number(v) <= 6

const isPlan = (v: unknown): v is Plan =>
  isObject(v) &&
  isDay(v.start) &&
  typeof v.easyPace === 'string' &&
  typeof v.racePace === 'string' &&
  isListOf(v.weeks, isWeek) &&
  (v.days === undefined || (Array.isArray(v.days) && v.days.every(isWeekday))) &&
  (v.longDay === undefined || isWeekday(v.longDay))

const isRace = (v: unknown): v is Race =>
  isObject(v) &&
  typeof v.id === 'string' &&
  typeof v.name === 'string' &&
  isDay(v.date) &&
  ['5k', '10k', 'half', 'marathon', 'custom'].includes(v.type as string) &&
  isPositive(v.distanceKm) &&
  (v.targetSec === null || isPositive(v.targetSec)) &&
  typeof v.active === 'boolean' &&
  (v.trainingFor === null || typeof v.trainingFor === 'string') &&
  (v.plan === null || isPlan(v.plan))

/** Reads the races and records, moving a version 1 plan into its own race. */
function readRaces(data: Fields): Pick<Saved, 'races' | 'records'> | null {
  if (data.version === 1) return isListOf(data.plan, isOldRecord) ? upgradeOldPlan(data.plan) : null
  const { races, records } = data
  if (!isListOf(races, isRace) || !isListOf(records, isRecord)) return null
  const ids = new Set(races.map((r) => r.id))
  const consistent =
    ids.size === races.length &&
    races.filter((r) => r.active).length <= 1 &&
    records.every((r) => ids.has(r.raceId))
  return consistent ? { races, records } : null
}

/** Reads a backup file. Throws a BackupError if anything in it looks wrong. */
export function parseBackup(text: string): Backup {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new BackupError('This file is not a backup, or it is damaged.')
  }
  if (!isObject(data) || data.app !== 'running-app') {
    throw new BackupError('This file is not a backup from this app.')
  }
  if (data.version !== 1 && data.version !== 2) {
    throw new BackupError('This backup was made by a newer version of the app.')
  }
  const { createdAt, runs } = data
  const saved = readRaces(data)
  if (
    typeof createdAt !== 'string' || Number.isNaN(Date.parse(createdAt)) ||
    !isListOf(runs, isRun) || !saved
  ) {
    throw new BackupError('This backup is damaged, so it was not restored.')
  }
  return { app: 'running-app', version: 2, createdAt, runs, ...saved }
}
