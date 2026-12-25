import { useState } from 'react'
import { Celebration } from './Celebration.tsx'
import { buildSessions, type Session } from './lib/plan.ts'
import { outcomeOf, progressOf } from './lib/progress.ts'
import type { Race, Saved, SessionRecord } from './lib/types.ts'
import { MatchPrompts, matchesFor } from './MatchPrompts.tsx'
import { ProgressBar } from './ProgressBar.tsx'
import { saveSessions } from './saveSessions.ts'

/** Shown after an import: which new runs were planned sessions? */
export function ImportMatches({ saved, onSaved }: { saved: Saved; onSaved: () => Promise<void> }) {
  // Races stay on screen after their last answer, so you can see the bar move.
  const [answered, setAnswered] = useState<string[]>([])
  const [finished, setFinished] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  async function answer(race: Race, record: SessionRecord, session: Session, isMatch: boolean) {
    try {
      await saveSessions(race, saved.records, [record])
      await onSaved()
      setFailed(false)
      setAnswered([...answered, race.id])
      if (isMatch && session.kind === 'race') setFinished(race.id)
    } catch {
      setFailed(true)
    }
  }

  return (
    <>
      {failed && (
        <p className="status error" role="alert">
          That change could not be saved. Check that your device has free space, then try again.
        </p>
      )}
      {saved.races.map((race) => {
        const sessions = buildSessions(race, saved.records)
        const matches = matchesFor(race, sessions, saved.runs)
        const progress = progressOf(race, sessions)
        if (!progress || (matches.length === 0 && !answered.includes(race.id))) return null
        return (
          <section className="import-matches" key={race.id}>
            <h2>{race.name}</h2>
            <ProgressBar progress={progress} label={`${race.name} progress`} />
            {matches.length === 0 && <p role="status">All your new runs are checked.</p>}
            {outcomeOf(sessions) === 'completed' && finished === race.id && (
              <div className="panel celebrate" role="status">
                <Celebration />
                <h2>You finished {race.name}!</h2>
              </div>
            )}
            <MatchPrompts
              matches={matches}
              runs={saved.runs}
              onAnswer={(record, session, isMatch) => void answer(race, record, session, isMatch)}
            />
          </section>
        )
      })}
    </>
  )
}
