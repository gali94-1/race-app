import type { PlannedSession, PlanWeek, Race, SessionRecord } from './types.ts'

/*
 * The app's original plan, from when it had a single race. It is kept so that
 * older saved data and older backups can be moved into the "Half Marathon" race.
 * The sessions are exactly as they were written. Do not edit them.
 */

const HALF_KM = 21.0975

const session = (
  id: string,
  text: string,
  km: number,
  kind: PlannedSession['kind'],
  optional = false,
): PlannedSession => ({ id, text, km, kind, optional })

const WEEKS: PlanWeek[] = [
  {
    name: 'This weekend',
    monday: '2026-12-21',
    rest: { date: '2026-12-26', text: 'Rest' },
    sessions: [session('2026-12-27', '8 km easy', 8, 'easy')],
  },
  {
    name: 'Week 1',
    monday: '2026-12-28',
    sessions: [
      session('2026-12-30', '4 km easy', 4, 'easy'),
      session('2027-01-02', '3 km easy', 3, 'easy', true),
      session('2027-01-03', '12 km easy', 12, 'easy'),
    ],
  },
  {
    name: 'Week 2',
    monday: '2027-01-04',
    sessions: [
      session('2027-01-06', '5 km, middle 2 km at 5:38', 5, 'pace'),
      session('2027-01-09', '3 km easy', 3, 'easy', true),
      session('2027-01-10', '14 km easy', 14, 'easy'),
    ],
  },
  {
    name: 'Week 3',
    monday: '2027-01-11',
    sessions: [
      session('2027-01-13', '6 km, middle 3 km at 5:38', 6, 'pace'),
      session('2027-01-16', '3 km easy', 3, 'easy', true),
      session('2027-01-17', '16 km, last 3 km at 5:38 if comfortable', 16, 'pace'),
    ],
  },
  {
    name: 'Week 4',
    monday: '2027-01-18',
    sessions: [
      session('2027-01-20', '5 km, middle 2 km at 5:38', 5, 'pace'),
      session('2027-01-23', '3 km easy', 3, 'easy', true),
      session('2027-01-24', '10 km easy', 10, 'easy'),
    ],
  },
  {
    name: 'Race week',
    monday: '2027-01-25',
    rest: { date: '2027-01-30', text: 'rest' },
    sessions: [
      session('2027-01-27', '4 km, middle 1 km at 5:38', 4, 'pace'),
      session('2027-01-31', 'race', HALF_KM, 'race'),
    ],
  },
]

export const FIRST_RACE: Race = {
  id: 'half-marathon-2027-01-31',
  name: 'Half Marathon',
  date: '2027-01-31',
  type: 'half',
  distanceKm: HALF_KM,
  targetSec: 7140, // 1:59:00
  active: true,
  trainingFor: null,
  plan: { start: '2026-12-25', easyPace: '6:15–6:50', racePace: '5:38', weeks: WEEKS },
}

/** A record from before the app had races. */
export type OldRecord = Omit<SessionRecord, 'raceId'>

/** Moves the original plan's records, unchanged, into the first race. */
export function upgradeOldPlan(old: OldRecord[]): { races: Race[]; records: SessionRecord[] } {
  return { races: [FIRST_RACE], records: old.map((r) => ({ ...r, raceId: FIRST_RACE.id })) }
}
