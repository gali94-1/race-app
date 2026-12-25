import type { Run, SessionRecord } from './types.ts'

/* Turns everything the app stores into one file, and checks a file before restoring it. */

export interface Backup {
  app: 'running-app'
  version: 1
  createdAt: string
  runs: Run[]
  plan: SessionRecord[]
}

export class BackupError extends Error {}

export function makeBackup(runs: Run[], plan: SessionRecord[], now: Date): Backup {
  return { app: 'running-app', version: 1, createdAt: now.toISOString(), runs, plan }
}

type Fields = Record<string, unknown>

const isObject = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isNumberOrNull = (v: unknown) => v === null || isNumber(v)
const isDay = (v: unknown) =>
  typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v))

const isRun = (v: unknown): v is Run =>
  isObject(v) &&
  typeof v.id === 'string' &&
  isNumber(v.start) &&
  isNumber(v.durationSec) &&
  isNumberOrNull(v.distanceKm) &&
  isNumberOrNull(v.avgHeartRate)

const isRecord = (v: unknown): v is SessionRecord =>
  isObject(v) &&
  isDay(v.id) &&
  isDay(v.date) &&
  ['planned', 'done', 'skipped'].includes(v.status as string) &&
  (v.effort === null || (Number.isInteger(v.effort) && Number(v.effort) >= 1 && Number(v.effort) <= 10)) &&
  (v.pain === null || typeof v.pain === 'boolean') &&
  typeof v.notes === 'string' &&
  (v.runId === null || typeof v.runId === 'string') &&
  Array.isArray(v.rejectedRunIds) &&
  v.rejectedRunIds.every((id) => typeof id === 'string') &&
  typeof v.skipAnswered === 'boolean'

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
  if (data.version !== 1) {
    throw new BackupError('This backup was made by a different version of the app.')
  }
  const { createdAt, runs, plan } = data
  if (
    typeof createdAt !== 'string' || Number.isNaN(Date.parse(createdAt)) ||
    !Array.isArray(runs) || !runs.every(isRun) ||
    !Array.isArray(plan) || !plan.every(isRecord)
  ) {
    throw new BackupError('This backup is damaged, so it was not restored.')
  }
  return { app: 'running-app', version: 1, createdAt, runs, plan }
}
