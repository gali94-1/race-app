import type { Session } from './plan.ts'
import type { Race } from './types.ts'

/** How a race ended. null while it is still to come, or not yet answered. */
export type Outcome = 'completed' | 'missed' | null

/** Read from the race's own session, so there is only one place that records it. */
export function outcomeOf(sessions: Session[]): Outcome {
  const status = sessions.find((s) => s.kind === 'race')?.record.status
  return status === 'done' ? 'completed' : status === 'skipped' ? 'missed' : null
}

export interface Progress {
  percent: number
  doneKm: number
  totalKm: number
}

/**
 * Completed distance out of all planned distance, race included. Skipped
 * sessions are left out. Planned distances are used, so running further than
 * planned does not add anything. Only finishing the race gives 100%.
 */
export function progressOf(race: Race, sessions: Session[]): Progress | null {
  if (sessions.length === 0) return null
  const km = (s: Session) => (s.kind === 'race' ? race.distanceKm : s.km)
  const sum = (list: Session[]) => list.reduce((total, s) => total + km(s), 0)
  const doneKm = sum(sessions.filter((s) => s.record.status === 'done'))
  const totalKm = sum(sessions.filter((s) => s.record.status !== 'skipped'))
  const share = totalKm > 0 ? Math.floor((doneKm / totalKm) * 100 + 1e-9) : 0
  return {
    percent: outcomeOf(sessions) === 'completed' ? 100 : Math.min(99, share),
    doneKm,
    totalKm,
  }
}
