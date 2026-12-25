import { useEffect, useState } from 'react'
import { savePlan } from './lib/db.ts'
import { formatDuration, formatPace, formatWeekday } from './lib/format.ts'
import {
  EASY_PACE, RACE_DATE, RACE_PACE, WEEKS, addDays, buildSessions, confirmRun, currentPain,
  daysBetween, fromDay, matchSuggestions, needsCare, nextSessions, setStatus, skipSuggestions, toDay,
  type Session,
} from './lib/plan.ts'
import type { Run, SessionRecord } from './lib/types.ts'
import { SessionRow } from './SessionRow.tsx'

const describeRun = (run: Run) =>
  [
    run.distanceKm === null ? 'distance not recorded' : `${run.distanceKm.toFixed(2)} km`,
    formatDuration(run.durationSec),
    run.distanceKm ? `${formatPace(run.durationSec / run.distanceKm)} min/km` : null,
  ]
    .filter(Boolean)
    .join(', ')

const describe = (s: Session) => `${formatWeekday(fromDay(s.record.date))}: ${s.text}`

export function PlanScreen(props: {
  runs: Run[]
  records: SessionRecord[]
  now: Date
  onSaved: () => Promise<void>
}) {
  const { runs, now, onSaved } = props
  const [openId, setOpenId] = useState<string | null>(null)
  const [saveFailed, setSaveFailed] = useState(false)
  /** The id of something to bring into view. A new object each time, so it can repeat. */
  const [jump, setJump] = useState<{ to: string } | null>(null)

  // Runs after the screen has been drawn, so new advice is there to scroll to.
  useEffect(() => {
    const element = jump && document.getElementById(jump.to)
    element?.scrollIntoView()
    element?.focus({ preventScroll: true })
  }, [jump])

  const today = toDay(now)
  const sessions = buildSessions(props.records)
  const next = nextSessions(sessions, today)
  const daysLeft = daysBetween(today, RACE_DATE)
  const pain = currentPain(sessions)

  async function save(...records: SessionRecord[]) {
    try {
      await savePlan(records)
      setSaveFailed(false)
      await onSaved()
      return true
    } catch {
      setSaveFailed(true)
      return false
    }
  }

  function openSession(id: string) {
    setOpenId(id)
    setJump({ to: `session-${id}` })
  }

  /** Saves effort, pain and notes, then shows any advice that follows from them. */
  async function saveDetails(session: Session, record: SessionRecord) {
    const saved = await save(record)
    if (saved && needsCare({ ...session, record })) setJump({ to: 'advice' })
    return saved
  }

  return (
    <div>
      {saveFailed && (
        <p className="error" role="alert">
          That change could not be saved. Check that your device has free space, then try again.
        </p>
      )}

      <p className="countdown">
        {daysLeft > 0 ? (
          <>
            <strong>{daysLeft}</strong> {daysLeft === 1 ? 'day' : 'days'} to race day, 31 January 2027
          </>
        ) : daysLeft === 0 ? (
          <strong>Race day</strong>
        ) : (
          'Race day was 31 January 2027'
        )}
      </p>

      <section className="panel" aria-labelledby="next-title">
        {next.length === 0 ? (
          <h2 id="next-title">No sessions left to do</h2>
        ) : (
          <>
            <h2 id="next-title">
              {next[0].record.date === today ? 'Today' : 'Next'}, {formatWeekday(fromDay(next[0].record.date))}
            </h2>
            {next.map((s) => (
              <div key={s.id}>
                <p className="next-text">{s.text}</p>
                {s.optional && <p className="note">Optional</p>}
                <div className="actions">
                  <button className="button" onClick={() => openSession(s.id)}>
                    Record or move
                  </button>
                </div>
              </div>
            ))}
          </>
        )}
        <dl className="paces">
          <div>
            <dt>Easy pace</dt>
            <dd>{EASY_PACE} min/km</dd>
          </div>
          <div>
            <dt>Race pace</dt>
            <dd>{RACE_PACE} min/km</dd>
          </div>
        </dl>
      </section>

      <div className="prompts" id="advice" tabIndex={-1} aria-label="Advice and suggestions" role="group">
        {pain && (
          <section className="panel warn">
            <h2>Don't run through pain</h2>
            <p>
              You recorded pain on {formatWeekday(fromDay(pain.record.date))}. Rest until it has gone.
              If it is severe, does not settle or comes back, see a doctor or physiotherapist.
            </p>
            <p>This stays here until you record a later session without pain.</p>
          </section>
        )}

        {skipSuggestions(sessions, today).map(({ target, because }) => {
          const answered = because.map((s) => ({ ...s.record, skipAnswered: true }))
          return (
            <section className="panel warn" key={target.id}>
              <h2>Skip the next optional run?</h2>
              <p>
                You recorded{' '}
                {because
                  .map((s) => {
                    const reasons = [
                      s.record.pain && 'pain',
                      s.kind === 'easy' && s.record.effort !== null && s.record.effort >= 8 &&
                        `effort ${s.record.effort} on an easy run`,
                    ].filter(Boolean)
                    return `${reasons.join(' and ')} on ${formatWeekday(fromDay(s.record.date))}`
                  })
                  .join(', and ')}
                . The next optional run is {describe(target)}.
              </p>
              <div className="actions">
                <button
                  className="button"
                  onClick={() => save(...answered, setStatus(target.record, 'skipped'))}
                >
                  Skip that run
                </button>
                <button className="button secondary" onClick={() => save(...answered)}>
                  Keep it
                </button>
              </div>
            </section>
          )
        })}

        {matchSuggestions(sessions, runs).map(({ session, run }) => (
          <section className="panel" key={`${session.id} ${run.id}`}>
            <h2>Is this your session?</h2>
            <p>Planned for {describe(session)}</p>
            <p>Imported run that day: {describeRun(run)}</p>
            <div className="actions">
              <button
                className="button"
                onClick={async () => {
                  if (await save(confirmRun(session.record, run.id))) openSession(session.id)
                }}
              >
                Yes, mark as done
              </button>
              <button
                className="button secondary"
                onClick={() =>
                  save({ ...session.record, rejectedRunIds: [...session.record.rejectedRunIds, run.id] })
                }
              >
                No, not this one
              </button>
            </div>
          </section>
        ))}
      </div>

      {WEEKS.map((week) => {
        const sunday = addDays(week.monday, 6)
        // Sessions appear in the week they are on now, not the one they came from.
        const inWeek = sessions.filter((s) => s.record.date >= week.monday && s.record.date <= sunday)
        const { rest } = week
        const showRest = rest && !inWeek.some((s) => s.record.date === rest.date)
        const rows = [
          ...inWeek.map((s) => ({
            date: s.record.date,
            row: (
              <SessionRow
                key={s.id}
                session={s}
                sessions={sessions}
                today={today}
                linkedRun={
                  s.record.runId === null
                    ? null
                    : describeRunById(runs, s.record.runId)
                }
                open={openId === s.id}
                onToggle={() => setOpenId(openId === s.id ? null : s.id)}
                onSave={save}
                onSaveDetails={(record) => saveDetails(s, record)}
              />
            ),
          })),
          ...(showRest
            ? [{
                date: rest.date,
                row: (
                  <li className="rest" key="rest">
                    <span>{formatWeekday(fromDay(rest.date))}</span>
                    <span>{rest.text}</span>
                  </li>
                ),
              }]
            : []),
        ].sort((a, b) => a.date.localeCompare(b.date))

        return (
          <section className="plan-week" key={week.name}>
            <h3>{week.name}</h3>
            <ul>{rows.map((r) => r.row)}</ul>
          </section>
        )
      })}
    </div>
  )
}

function describeRunById(runs: Run[], id: string) {
  const run = runs.find((r) => r.id === id)
  return run ? describeRun(run) : 'this run is no longer in your imported runs'
}
