import type { Race, RaceType } from './types.ts'

export const RACE_TYPES: { type: RaceType; label: string; km: number | null }[] = [
  { type: '5k', label: '5k', km: 5 },
  { type: '10k', label: '10k', km: 10 },
  { type: 'half', label: 'Half marathon', km: 21.0975 },
  { type: 'marathon', label: 'Marathon', km: 42.195 },
  { type: 'custom', label: 'Custom distance', km: null },
]

export const describeDistance = (race: Race) =>
  race.type === 'custom'
    ? `${Number(race.distanceKm.toFixed(2))} km`
    : RACE_TYPES.find((t) => t.type === race.type)!.label

/** 7140 -> "1:59:00" */
export function formatTarget(seconds: number): string {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${Math.floor(seconds / 3600)}:${two(Math.floor((seconds % 3600) / 60))}:${two(seconds % 60)}`
}

export const describeTarget = (race: Race) =>
  race.targetSec === null ? 'Finish comfortably' : `Target ${formatTarget(race.targetSec)}`

export const byDate = (a: Race, b: Race) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name)

/** Upcoming races overlap when you would be training for both at the same time. */
export function overlaps(a: Race, b: Race, today: string): boolean {
  if (a.id === b.id || a.date < today || b.date < today) return false
  const start = (race: Race) => race.plan?.start ?? today
  return start(a) <= b.date && start(b) <= a.date
}

/** The race to ask about when `race` overlaps others: the active one first, then the nearest. */
export function overlappingRace(race: Race, races: Race[], today: string): Race | null {
  const found = races.filter((r) => overlaps(race, r, today)).sort(byDate)
  return found.find((r) => r.active) ?? found[0] ?? null
}

/** Makes one race active and pauses every other race. */
export const setActive = (races: Race[], id: string): Race[] =>
  races.map((r) => ({ ...r, active: r.id === id }))

/**
 * Adds or replaces a race, and forgets training-run links that no longer make sense.
 * `finished` holds the ids of races that are completed or missed.
 */
export function putRace(races: Race[], race: Race, today: string, finished: string[] = []): Race[] {
  const exists = races.some((r) => r.id === race.id)
  const next = exists ? races.map((r) => (r.id === race.id ? race : r)) : [...races, race]
  const active = next.find((r) => r.active)
  // With nothing else to train for, a new race becomes the active one.
  const activate =
    !exists && race.date >= today && (!active || active.date < today || finished.includes(active.id))
  return cleanLinks(activate ? setActive(next, race.id) : next)
}

/** Answers the overlap question. */
export function answerOverlap(races: Race[], a: Race, b: Race, activeId: string, asTraining: boolean) {
  const [earlier, later] = [a, b].sort(byDate)
  return cleanLinks(
    setActive(races, activeId).map((r) =>
      r.id === earlier.id ? { ...r, trainingFor: asTraining ? later.id : null } : r,
    ),
  )
}

/** A race can only be a training run for a race that exists and is later. */
export function cleanLinks(races: Race[]): Race[] {
  const dates = new Map(races.map((r) => [r.id, r.date]))
  return races.map((r) =>
    r.trainingFor !== null && !((dates.get(r.trainingFor) ?? '') > r.date) ? { ...r, trainingFor: null } : r,
  )
}
