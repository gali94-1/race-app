import { formatDuration, formatPace, formatWeekday } from './lib/format.ts'
import { confirmRun, fromDay, matchSuggestions, type Session } from './lib/plan.ts'
import { isTyped } from './lib/typedRuns.ts'
import type { Race, Run, SessionRecord } from './lib/types.ts'

export const describeRun = (run: Run) =>
  [
    run.distanceKm === null ? 'distance not recorded' : `${run.distanceKm.toFixed(2)} km`,
    formatDuration(run.durationSec),
    run.distanceKm ? `${formatPace(run.durationSec / run.distanceKm)} min/km` : null,
    run.avgHeartRate ? `${Math.round(run.avgHeartRate)} bpm` : null,
  ]
    .filter(Boolean)
    .join(', ')

/** A paused race asks only when a typed run might have been imported as well. */
export const matchesFor = (race: Race, sessions: Session[], runs: Run[]) =>
  matchSuggestions(sessions, runs).filter(({ session }) => race.active || isTyped(session.record.runId))

/** Asks about imported runs that could be planned sessions. Nothing changes until you answer. */
export function MatchPrompts(props: {
  matches: { session: Session; run: Run }[]
  runs: Run[]
  onAnswer: (record: SessionRecord, session: Session, isMatch: boolean) => void
}) {
  return props.matches.map(({ session, run }) => {
    const { record } = session
    const typed = isTyped(record.runId) && props.runs.find((r) => r.id === record.runId)
    return (
      <section className="panel" key={`${record.raceId} ${session.id} ${run.id}`}>
        <h2>
          {typed
            ? 'Is this the run you typed in?'
            : session.kind === 'race'
              ? 'Is this your race?'
              : 'Is this your session?'}
        </h2>
        <p>
          Planned for {formatWeekday(fromDay(record.date))}: {session.text}
        </p>
        {typed && <p>You typed in: {describeRun(typed)}</p>}
        <p>Imported run that day: {describeRun(run)}</p>
        <div className="actions">
          <button
            className="button"
            onClick={() => props.onAnswer(confirmRun(record, run.id), session, true)}
          >
            {typed ? 'Yes, use the imported run' : 'Yes, mark as done'}
          </button>
          <button
            className="button secondary"
            onClick={() =>
              props.onAnswer(
                { ...record, rejectedRunIds: [...record.rejectedRunIds, run.id] },
                session,
                false,
              )
            }
          >
            No, not this one
          </button>
        </div>
      </section>
    )
  })
}
