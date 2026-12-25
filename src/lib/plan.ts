import { isTyped } from './typedRuns.ts'
import type { PlannedSession, Race, Run, SessionRecord } from './types.ts'

/*
 * The rules for following a plan. A plan's sessions are fixed: nothing here
 * changes their wording or distance. Only a SessionRecord (date, status,
 * effort...) can change, so missed distance can never move elsewhere.
 */

/** A planned session together with what you have recorded for it. */
export type Session = PlannedSession & { record: SessionRecord }

// ---------- Dates. Kept as YYYY-MM-DD text, which also sorts correctly. ----------

const two = (n: number) => String(n).padStart(2, '0')

/** The calendar date on this device. */
export function toDay(time: Date | number): string {
  const d = new Date(time)
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}

/** Local midnight, for showing a date on screen. */
export function fromDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(day: string, days: number): string {
  const d = fromDay(day)
  return toDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days))
}

/** Whole calendar days from one date to another, unaffected by clock changes. */
export function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / 86_400_000
}

// ---------- Sessions ----------

/** An id is the session's date in the plan, plus "#2" if a kept session already has that id. */
export const originalDate = (id: string) => id.slice(0, 10)

export function blankRecord(raceId: string, id: string): SessionRecord {
  return {
    raceId, id, date: originalDate(id), status: 'planned', effort: null, pain: null, notes: '',
    runId: null, rejectedRunIds: [], skipAnswered: false,
  }
}

/** A race's whole plan in date order, with your records for that race applied. */
export function buildSessions(race: Race, records: SessionRecord[]): Session[] {
  const byId = new Map(records.filter((r) => r.raceId === race.id).map((r) => [r.id, r]))
  return (race.plan?.weeks ?? [])
    .flatMap((w) => w.sessions)
    .map((s) => ({ ...s, record: byId.get(s.id) ?? blankRecord(race.id, s.id) }))
    .sort((a, b) => a.record.date.localeCompare(b.record.date))
}

/** Sessions on the first day, today or later, that still has something to do. */
export function nextSessions(sessions: Session[], today: string): Session[] {
  const waiting = sessions.filter((s) => s.record.status === 'planned' && s.record.date >= today)
  return waiting.filter((s) => s.record.date === waiting[0].record.date)
}

export interface MoveWarnings {
  sameDay: Session[]
  /** Three or more running days in a row, or empty. */
  daysInARow: string[]
}

/** What to warn about before moving a session. Skipped sessions are not running days. */
export function checkMove(sessions: Session[], id: string, newDate: string): MoveWarnings {
  const others = sessions.filter((s) => s.id !== id && s.record.status !== 'skipped')
  const days = new Set(others.map((s) => s.record.date))
  let first = newDate
  let last = newDate
  while (days.has(addDays(first, -1))) first = addDays(first, -1)
  while (days.has(addDays(last, 1))) last = addDays(last, 1)
  const length = daysBetween(first, last) + 1
  return {
    sameDay: others.filter((s) => s.record.date === newDate),
    daysInARow: length >= 3 ? Array.from({ length }, (_, i) => addDays(first, i)) : [],
  }
}

/** Pain on any session, or effort of 8+ on an easy run that was done. */
export function needsCare(s: Session): boolean {
  const { status, pain, effort } = s.record
  if (status === 'planned') return false
  return pain === true || (status === 'done' && s.kind === 'easy' && effort !== null && effort >= 8)
}

export interface SkipSuggestion {
  /** The optional run it suggests skipping. */
  target: Session
  /** The sessions that led to the suggestion. */
  because: Session[]
}

/**
 * Suggests skipping the next optional run. Only ever a suggestion: nothing
 * changes until you agree. If that run is already done, skipped or past, there
 * is no suggestion, rather than reaching for a later one.
 */
export function skipSuggestions(sessions: Session[], today: string): SkipSuggestion[] {
  const result: SkipSuggestion[] = []
  for (const s of sessions) {
    if (!needsCare(s) || s.record.skipAnswered) continue
    const target = sessions.find((o) => o.optional && o.record.date > s.record.date)
    if (!target || target.record.status !== 'planned' || target.record.date < today) continue
    const existing = result.find((r) => r.target.id === target.id)
    if (existing) existing.because.push(s)
    else result.push({ target, because: [s] })
  }
  return result
}

/** The latest session with a pain answer, if that answer was yes. */
export function currentPain(sessions: Session[]): Session | null {
  const latest = sessions.findLast((s) => s.record.status !== 'planned' && s.record.pain !== null)
  return latest?.record.pain ? latest : null
}

/**
 * Imported runs on a session's date, for you to confirm or turn down. A session
 * with a run you typed in still asks, so the imported one can replace it.
 */
export function matchSuggestions(sessions: Session[], runs: Run[]): { session: Session; run: Run }[] {
  const used = new Set(sessions.map((s) => s.record.runId))
  return sessions.flatMap((session) => {
    const { status, runId, date, rejectedRunIds } = session.record
    if (status === 'skipped' || (runId && !isTyped(runId))) return []
    return runs
      .filter((r) => !isTyped(r.id) && toDay(r.start) === date && !used.has(r.id) && !rejectedRunIds.includes(r.id))
      .map((run) => ({ session, run }))
  })
}

// ---------- Changes. Each returns a new record and touches no other session. ----------

export const confirmRun = (r: SessionRecord, runId: string): SessionRecord => ({
  ...r, runId, status: 'done',
})

export const setStatus = (r: SessionRecord, status: SessionRecord['status']): SessionRecord => ({
  ...r, status, runId: status === 'done' ? r.runId : null,
})

export function saveNotes(
  s: Session,
  changes: Pick<SessionRecord, 'effort' | 'pain' | 'notes'>,
): SessionRecord {
  const record = { ...s.record, ...changes }
  // Ask again only when this answer is newly a reason for care.
  const stillAnswered = s.record.skipAnswered && needsCare(s) && needsCare({ ...s, record })
  return { ...record, skipAnswered: stillAnswered }
}
