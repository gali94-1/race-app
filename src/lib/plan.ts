import type { Run, SessionRecord } from './types.ts'

/*
 * The training plan and its rules. The sessions below are fixed: nothing in the
 * app ever changes their wording or distance. Only a SessionRecord (date,
 * status, effort...) can change, so missed distance can never move elsewhere.
 */

export const EASY_PACE = '6:15–6:50'
export const RACE_PACE = '5:38'
export const RACE_DATE = '2027-01-31'
export const FIRST_DATE = '2026-12-25'

type Kind = 'easy' | 'pace' | 'race'

export interface PlannedSession {
  id: string
  text: string
  kind: Kind
  optional: boolean
}

export interface PlanWeek {
  name: string
  monday: string
  rest?: { date: string; text: string }
  sessions: PlannedSession[]
}

const session = (id: string, text: string, kind: Kind, optional = false): PlannedSession => ({
  id, text, kind, optional,
})

export const WEEKS: PlanWeek[] = [
  {
    name: 'This weekend',
    monday: '2026-12-21',
    rest: { date: '2026-12-26', text: 'Rest' },
    sessions: [session('2026-12-27', '8 km easy', 'easy')],
  },
  {
    name: 'Week 1',
    monday: '2026-12-28',
    sessions: [
      session('2026-12-30', '4 km easy', 'easy'),
      session('2027-01-02', '3 km easy', 'easy', true),
      session('2027-01-03', '12 km easy', 'easy'),
    ],
  },
  {
    name: 'Week 2',
    monday: '2027-01-04',
    sessions: [
      session('2027-01-06', '5 km, middle 2 km at 5:38', 'pace'),
      session('2027-01-09', '3 km easy', 'easy', true),
      session('2027-01-10', '14 km easy', 'easy'),
    ],
  },
  {
    name: 'Week 3',
    monday: '2027-01-11',
    sessions: [
      session('2027-01-13', '6 km, middle 3 km at 5:38', 'pace'),
      session('2027-01-16', '3 km easy', 'easy', true),
      session('2027-01-17', '16 km, last 3 km at 5:38 if comfortable', 'pace'),
    ],
  },
  {
    name: 'Week 4',
    monday: '2027-01-18',
    sessions: [
      session('2027-01-20', '5 km, middle 2 km at 5:38', 'pace'),
      session('2027-01-23', '3 km easy', 'easy', true),
      session('2027-01-24', '10 km easy', 'easy'),
    ],
  },
  {
    name: 'Race week',
    monday: '2027-01-25',
    rest: { date: '2027-01-30', text: 'rest' },
    sessions: [
      session('2027-01-27', '4 km, middle 1 km at 5:38', 'pace'),
      session('2027-01-31', 'race', 'race'),
    ],
  },
]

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

export function blankRecord(id: string): SessionRecord {
  return {
    id, date: id, status: 'planned', effort: null, pain: null, notes: '',
    runId: null, rejectedRunIds: [], skipAnswered: false,
  }
}

/** The whole plan in date order, with your records applied. */
export function buildSessions(records: SessionRecord[]): Session[] {
  const byId = new Map(records.map((r) => [r.id, r]))
  return WEEKS.flatMap((w) => w.sessions)
    .map((s) => ({ ...s, record: byId.get(s.id) ?? blankRecord(s.id) }))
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

/** Imported runs on a session's date, for you to confirm or turn down. */
export function matchSuggestions(sessions: Session[], runs: Run[]): { session: Session; run: Run }[] {
  const used = new Set(sessions.map((s) => s.record.runId))
  return sessions.flatMap((session) => {
    const { status, runId, date, rejectedRunIds } = session.record
    if (status === 'skipped' || runId) return []
    return runs
      .filter((r) => toDay(r.start) === date && !used.has(r.id) && !rejectedRunIds.includes(r.id))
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
