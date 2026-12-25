import { saveRecords } from './lib/db.ts'
import { isTyped } from './lib/typedRuns.ts'
import type { Race, Run, SessionRecord } from './lib/types.ts'

/** Saves changed session records, with everything that has to change along with them. */
export function saveSessions(
  race: Race,
  before: SessionRecord[],
  changed: SessionRecord[],
  typed: Run | null = null,
): Promise<void> {
  // A typed run goes when its session is undone, or an imported run replaces it.
  const replaced = changed.flatMap((record) => {
    const old = before.find((r) => r.raceId === record.raceId && r.id === record.id)?.runId ?? null
    return isTyped(old) && old !== record.runId ? [old!] : []
  })
  // Missing the race closes its plan, so it stops being the active one.
  const raceDay = race.plan?.weeks.flatMap((w) => w.sessions).find((s) => s.kind === 'race')
  const isMissed = changed.some((r) => r.id === raceDay?.id && r.status === 'skipped')
  return saveRecords(changed, typed ? [typed] : [], replaced, isMissed ? [{ ...race, active: false }] : [])
}
