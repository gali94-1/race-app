import { addDays, buildSessions, originalDate, type Session } from './plan.ts'
import { limitDaysInARow, mondayOf } from './planner.ts'
import type { Plan, PlannedSession, PlanWeek, Race, SessionRecord } from './types.ts'

/*
 * Swaps the future part of a plan for a new one. Anything already done, skipped,
 * in the past or with notes is kept, wording and records included.
 */

export interface Change {
  plan: Plan
  /** Every record for this race after the change. */
  records: SessionRecord[]
  kept: Session[]
  removed: Session[]
  added: PlannedSession[]
  /** Future sessions that are the same before and after. */
  same: PlannedSession[]
}

const isKept = (s: Session, today: string) =>
  s.record.date < today || s.record.status !== 'planned' || s.record.notes.trim() !== ''

export function rebuildPlan(race: Race, records: SessionRecord[], fresh: Plan, today: string): Change {
  const current = buildSessions(race, records)
  const kept = current.filter((s) => isKept(s, today))
  const replaced = current.filter((s) => !isKept(s, today))
  const keptDays = new Set(kept.map((s) => s.record.date))
  const keptIds = new Set(kept.map((s) => s.id))
  const raceIsKept = kept.some((s) => s.kind === 'race')

  // A new session never lands on a day that already has a kept one.
  const freshWeeks = limitDaysInARow(
    fresh.weeks.map((w) => ({
      ...w,
      sessions: w.sessions.filter((s) => (s.kind === 'race' ? !raceIsKept : !keptDays.has(s.id))),
    })),
    [...keptDays],
  )
  const newId = (id: string) => {
    let result = id
    for (let n = 2; keptIds.has(result); n++) result = `${id}#${n}`
    return result
  }
  const added = freshWeeks.flatMap((w) => w.sessions).map((s) => ({ ...s, id: newId(s.id) }))

  const plan: Plan = {
    ...fresh,
    start: race.plan && race.plan.start < fresh.start ? race.plan.start : fresh.start,
    weeks: mergeWeeks(race.plan, kept, added),
  }

  const isSame = (a: Session, b: PlannedSession) =>
    a.record.date === originalDate(b.id) && a.text === b.text
  return {
    plan,
    records: kept.map((s) => s.record).filter((r) => records.some((old) => old.id === r.id)),
    kept,
    removed: replaced.filter((s) => !added.some((a) => isSame(s, a))),
    added: added.filter((a) => !replaced.some((s) => isSame(s, a))),
    same: added.filter((a) => replaced.some((s) => isSame(s, a))),
  }
}

function mergeWeeks(old: Plan | null, kept: Session[], added: PlannedSession[]): PlanWeek[] {
  const plain = kept.map(({ record: _, ...session }): PlannedSession => session)
  const sessions = [...plain, ...added]
  const mondays = [...new Set(sessions.map((s) => mondayOf(originalDate(s.id))))].sort()
  const raceMonday = mondays.find((m) =>
    sessions.some((s) => s.kind === 'race' && mondayOf(originalDate(s.id)) === m),
  )

  // New weeks carry on from the old plan's numbering.
  const numbered = old?.weeks.find((w) => /^Week \d+$/.test(w.name))
  const weekOne = numbered
    ? addDays(numbered.monday, -7 * (Number(numbered.name.slice(5)) - 1))
    : mondays[0]
  const weeksFrom = (monday: string) =>
    Math.round((Date.parse(monday) - Date.parse(weekOne)) / (7 * 86_400_000)) + 1

  return mondays.map((monday) => {
    const oldWeek = old?.weeks.find((w) => w.monday === monday)
    const keepsName = oldWeek && oldWeek.name !== 'Race week' && !/^Week/.test(oldWeek.name)
    const number = weeksFrom(monday)
    return {
      name:
        monday === raceMonday ? 'Race week'
        : keepsName ? oldWeek.name
        : number < 1 ? 'First days'
        : `Week ${number}`,
      monday,
      ...(oldWeek?.rest && !sessions.some((s) => s.id.startsWith(oldWeek.rest!.date)) ? { rest: oldWeek.rest } : {}),
      sessions: sessions
        .filter((s) => mondayOf(originalDate(s.id)) === monday)
        .sort((a, b) => a.id.localeCompare(b.id)),
    }
  })
}
