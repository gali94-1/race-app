import { useEffect, useState } from 'react'
import { Celebration } from './Celebration.tsx'
import { formatDate, formatShortDate, formatWeekday } from './lib/format.ts'
import {
  addDays,
  buildSessions,
  currentPain,
  daysBetween,
  fromDay,
  needsCare,
  nextSessions,
  setStatus,
  skipSuggestions,
  toDay,
  type Session,
} from './lib/plan.ts'
import { mondayOf } from './lib/planner.ts'
import { describeDistance, describeTarget } from './lib/races.ts'
import { outcomeOf, progressOf } from './lib/progress.ts'
import { isTyped } from './lib/typedRuns.ts'
import type { PlanWeek, Race, Run, SessionRecord } from './lib/types.ts'
import { MatchPrompts, describeRun, matchesFor } from './MatchPrompts.tsx'
import { ProgressBar } from './ProgressBar.tsx'
import { saveSessions } from './saveSessions.ts'
import { SessionRow } from './SessionRow.tsx'

const describe = (s: Session) => `${formatWeekday(fromDay(s.record.date))}: ${s.text}`

/** One race and its plan. A paused race shows its sessions, but gives no prompts. */
export function RaceScreen(props: {
  race: Race
  /** Name of the later race this one is a training run for. */
  trainingFor: string | null
  runs: Run[]
  records: SessionRecord[]
  now: Date
  onSaved: () => Promise<void>
  canPlan: boolean
  onMakeActive: () => void
  onDelete: () => void
}) {
  const { race, runs, now, onSaved } = props
  const { plan } = race
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [saveFailed, setSaveFailed] = useState(false)
  /** The id of something to bring into view. A new object each time, so it can repeat. */
  const [jump, setJump] = useState<{ to: string } | null>(null)

  // Runs after the screen has been drawn, so new advice is there to scroll to.
  useEffect(() => {
    const element = jump && document.getElementById(jump.to)
    element?.scrollIntoView()
    // For a session, that is the row's own button.
    const target = element?.querySelector<HTMLElement>('.row') ?? element
    target?.focus({ preventScroll: true })
  }, [jump])

  const today = toDay(now)
  const sessions = buildSessions(race, props.records)
  const next = nextSessions(sessions, today)
  const daysLeft = daysBetween(today, race.date)
  const pain = currentPain(sessions)
  const matches = matchesFor(race, sessions, runs)
  const raceDay = sessions.find((s) => s.kind === 'race')
  const outcome = outcomeOf(sessions)
  const progress = progressOf(race, sessions)
  // Confetti plays when you finish, not every time you look.
  const [justFinished, setJustFinished] = useState(false)

  // A session can be moved into a week the plan has no sessions for.
  const planWeeks = plan?.weeks ?? []
  const extraMondays = sessions
    .map((s) => mondayOf(s.record.date))
    .filter((monday, i, all) => all.indexOf(monday) === i && !planWeeks.some((w) => w.monday === monday))
  const weeks: PlanWeek[] = [
    ...planWeeks,
    ...extraMondays.map((monday): PlanWeek => ({
      name: `Week of ${formatShortDate(fromDay(monday))}`,
      monday,
      sessions: [],
    })),
  ]
    .filter((w) => w.rest || sessions.some((s) => mondayOf(s.record.date) === w.monday))
    .sort((a, b) => a.monday.localeCompare(b.monday))

  const save = (...records: SessionRecord[]) => saveWithRun(records, null)

  async function saveWithRun(records: SessionRecord[], typed: Run | null) {
    try {
      await saveSessions(race, props.records, records, typed)
      setSaveFailed(false)
      await onSaved()
      const finished = records.some((r) => r.id === raceDay?.id && r.status === 'done') && !outcome
      if (finished) {
        setJustFinished(true)
        setJump({ to: 'finish' })
      }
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

  /** Saves effort, pain and notes, closes the session, then shows any advice. */
  async function saveDetails(session: Session, record: SessionRecord, typed: Run | null) {
    const saved = await saveWithRun([record], typed)
    if (saved) {
      setOpenId(null)
      const showAdvice = race.active && needsCare({ ...session, record })
      setJump({ to: showAdvice ? 'advice' : `session-${session.id}` })
    }
    return saved
  }

  return (
    <div>
      <div className="back-bar">
        <a className="back-button" href="#/plan">
          <span aria-hidden="true">←</span> All races
        </a>
      </div>
      <h2 className="race-name">{race.name}</h2>
      <p className="note">
        {formatDate(fromDay(race.date))}. {describeDistance(race)}. {describeTarget(race)}.
        {props.trainingFor && ` Training run for ${props.trainingFor}.`}
      </p>

      {progress && <ProgressBar progress={progress} label={`${race.name} progress`} />}

      {saveFailed && (
        <p className="error" role="alert">
          That change could not be saved. Check that your device has free space, then try again.
        </p>
      )}

      <p className="countdown">
        {daysLeft > 0 ? (
          <>
            <strong>{daysLeft}</strong> {daysLeft === 1 ? 'day' : 'days'} to race day
          </>
        ) : daysLeft === 0 ? (
          <strong>Race day</strong>
        ) : (
          'Race day has passed'
        )}
      </p>

      {outcome === 'completed' && (
        <section className="panel celebrate" id="finish" tabIndex={-1}>
          {justFinished && <Celebration />}
          <h2>You finished {race.name}!</h2>
          <p>Well done. All that training paid off.</p>
          {raceDay && !raceDay.record.runId && (
            <div className="actions">
              <button className="button" onClick={() => openSession(raceDay.id)}>
                Add your time
              </button>
            </div>
          )}
        </section>
      )}
      {outcome === 'missed' && raceDay && (
        <section className="panel">
          <h2>Plan closed</h2>
          <p>
            You missed this race, so the app no longer gives suggestions for it. Everything you recorded is
            kept.
          </p>
          <div className="actions">
            <button className="button secondary" onClick={() => save(setStatus(raceDay.record, 'planned'))}>
              Reopen plan
            </button>
          </div>
        </section>
      )}
      {!outcome && raceDay && daysLeft <= 0 && (
        <section className="panel">
          <h2>How did the race go?</h2>
          <div className="actions">
            <button className="button" onClick={() => save(setStatus(raceDay.record, 'done'))}>
              I finished it
            </button>
            <button className="button secondary" onClick={() => save(setStatus(raceDay.record, 'skipped'))}>
              I missed it
            </button>
          </div>
          <p className="note">Choosing "I missed it" closes the plan. You can reopen it.</p>
        </section>
      )}

      {!race.active && !outcome && daysLeft >= 0 && (
        <section className="panel">
          <h2>Paused</h2>
          <p>You are not training for this race now, so it gives no suggestions.</p>
          <div className="actions">
            <button className="button" onClick={props.onMakeActive}>
              Make this my active race
            </button>
          </div>
        </section>
      )}

      {!plan && (
        <section className="panel">
          <h2>No training plan yet</h2>
          {props.canPlan ? (
            <>
              <p>Answer a few questions to make one. You can check it before it is saved.</p>
              <div className="actions">
                <a className="button" href={`#/plan/${race.id}/create`}>
                  Make a plan
                </a>
              </div>
            </>
          ) : (
            <p>The app makes plans for upcoming races of up to marathon distance.</p>
          )}
        </section>
      )}

      {plan && race.active && !outcome && (
        <section className="panel" aria-labelledby="next-title">
          {next.length === 0 ? (
            <h2 id="next-title">No sessions left to do</h2>
          ) : (
            <>
              <h2 id="next-title">
                {next[0].record.date === today ? 'Today' : 'Next'},{' '}
                {formatWeekday(fromDay(next[0].record.date))}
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
              <dd>{plan.easyPace ? `${plan.easyPace} min/km` : 'Easy enough to talk'}</dd>
            </div>
            {plan.racePace && (
              <div>
                <dt>Race pace</dt>
                <dd>{plan.racePace} min/km</dd>
              </div>
            )}
          </dl>
        </section>
      )}

      {race.active && (
        <div className="prompts" id="advice" tabIndex={-1} aria-label="Advice and suggestions" role="group">
          {pain && (
            <section className="panel warn">
              <h2>Don't run through pain</h2>
              <p>
                You recorded pain on {formatWeekday(fromDay(pain.record.date))}. Rest until it has gone. If it
                is severe, does not settle or comes back, see a doctor or physiotherapist.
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
                        s.kind === 'easy' &&
                          s.record.effort !== null &&
                          s.record.effort >= 8 &&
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
        </div>
      )}

      <MatchPrompts
        matches={matches}
        runs={runs}
        onAnswer={async (record, session, isMatch) => {
          const isSaved = await save(record)
          // Finishing the race has its own message to go to.
          if (isSaved && isMatch && session.kind !== 'race') openSession(session.id)
        }}
      />

      {weeks.map((week) => {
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
                race={race}
                session={s}
                sessions={sessions}
                today={today}
                linkedRun={
                  s.record.runId === null || isTyped(s.record.runId)
                    ? null
                    : describeRunById(runs, s.record.runId)
                }
                typedRun={
                  isTyped(s.record.runId) ? (runs.find((r) => r.id === s.record.runId) ?? null) : null
                }
                open={openId === s.id}
                onToggle={() => setOpenId(openId === s.id ? null : s.id)}
                onSave={save}
                onSaveDetails={(record, typed) => saveDetails(s, record, typed)}
              />
            ),
          })),
          ...(showRest
            ? [
                {
                  date: rest.date,
                  row: (
                    <li className="rest" key="rest">
                      <span>{formatWeekday(fromDay(rest.date))}</span>
                      <span>{rest.text}</span>
                    </li>
                  ),
                },
              ]
            : []),
        ].sort((a, b) => a.date.localeCompare(b.date))

        return (
          <section className="plan-week" key={week.monday}>
            <h3>{week.name}</h3>
            <ul>{rows.map((r) => r.row)}</ul>
          </section>
        )
      })}

      <section className="race-actions" aria-labelledby="race-actions-title">
        <h3 id="race-actions-title">This race</h3>
        {confirmDelete ? (
          <div className="panel warn" role="alert">
            <p>
              Delete {race.name}? This removes the race, its {sessions.length} sessions and everything you
              recorded in them. It cannot be undone.
            </p>
            <p>Your imported runs and other races are kept.</p>
            <div className="actions">
              <button className="button" onClick={() => setConfirmDelete(false)}>
                Keep it
              </button>
              <button className="button secondary" onClick={props.onDelete}>
                Delete race
              </button>
            </div>
          </div>
        ) : (
          <div className="actions">
            <a className="button secondary" href={`#/plan/${race.id}/edit`}>
              Edit race
            </a>
            {plan && props.canPlan && (
              <a className="button secondary" href={`#/plan/${race.id}/create`}>
                Rebuild plan
              </a>
            )}
            <button className="button secondary" onClick={() => setConfirmDelete(true)}>
              Delete race
            </button>
          </div>
        )}
      </section>
    </div>
  )
}

function describeRunById(runs: Run[], id: string) {
  const run = runs.find((r) => r.id === id)
  return run ? describeRun(run) : 'this run is no longer in your imported runs'
}
