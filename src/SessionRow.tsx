import { useState, type FormEvent } from 'react'
import { formatPace, formatWeekday } from './lib/format.ts'
import {
  checkMove,
  fromDay,
  originalDate,
  saveNotes,
  setStatus,
  type MoveWarnings,
  type Session,
} from './lib/plan.ts'
import { makeTypedRun, readFields, typedRunDay, type RunFields } from './lib/typedRuns.ts'
import type { Race, Run, SessionRecord } from './lib/types.ts'

const day = (date: string) => formatWeekday(fromDay(date))

export function SessionRow(props: {
  race: Race
  session: Session
  sessions: Session[]
  today: string
  /** Description of the confirmed imported run, if there is one. */
  linkedRun: string | null
  /** The run you typed in for this session, if there is one. */
  typedRun: Run | null
  open: boolean
  onToggle: () => void
  onSave: (record: SessionRecord) => Promise<boolean>
  onSaveDetails: (record: SessionRecord, typed: Run | null) => Promise<boolean>
}) {
  const { session, today, linkedRun, open, onToggle, onSave } = props
  const { record } = session
  const { status } = record
  const isRace = session.kind === 'race'

  const state =
    status === 'done'
      ? 'Done'
      : status === 'skipped'
        ? isRace
          ? 'Missed'
          : 'Skipped'
        : record.date === today
          ? 'Today'
          : record.date < today
            ? 'Not recorded'
            : ''
  const details = [
    session.optional && 'Optional',
    record.date !== originalDate(session.id) && `Moved from ${day(originalDate(session.id))}`,
    status === 'done' && record.effort !== null && `Effort ${record.effort}`,
    status !== 'planned' && record.pain && 'Pain',
  ].filter(Boolean)

  return (
    <li id={`session-${session.id}`}>
      <button className={`row ${status}`} aria-expanded={open} onClick={onToggle}>
        <span className="day">{day(record.date)}</span>
        <span className="what">
          {session.text}
          {details.length > 0 && <small>{details.join(', ')}</small>}
        </span>
        <span className={`state ${status}`}>{state}</span>
      </button>

      {/* Hidden rather than removed, so closing a row does not lose what you typed. */}
      <div className="edit" hidden={!open}>
        {status === 'planned' ? (
          <>
            <div className="actions">
              {(!isRace || record.date <= today) && (
                <button className="button" onClick={() => onSave(setStatus(record, 'done'))}>
                  {isRace ? 'I finished it' : 'Done'}
                </button>
              )}
              <button className="button secondary" onClick={() => onSave(setStatus(record, 'skipped'))}>
                {!isRace ? 'Skipped' : record.date <= today ? 'I missed it' : "I'm not running it"}
              </button>
            </div>
            {isRace && (
              <p className="note">
                {record.date > today && 'You can mark the race as finished from race day. '}
                If you miss it, its plan closes. You can reopen it.
              </p>
            )}
            {!isRace && (
              <MoveForm
                key={record.date}
                race={props.race}
                session={session}
                sessions={props.sessions}
                onSave={onSave}
              />
            )}
          </>
        ) : (
          <>
            {linkedRun && <p>Matched to your imported run: {linkedRun}.</p>}
            {status === 'skipped' && !isRace && (
              <p className="note">Your other sessions stay as they are. Don't add this distance to them.</p>
            )}
            <DetailsForm
              session={session}
              askForRun={status === 'done' && !linkedRun}
              typedRun={props.typedRun}
              onSave={props.onSaveDetails}
            />
            <div className="actions">
              <button className="button secondary" onClick={() => onSave(setStatus(record, 'planned'))}>
                {isRace && status === 'skipped'
                  ? 'Reopen plan'
                  : `Undo ${status === 'done' ? 'done' : 'skipped'}`}
              </button>
            </div>
          </>
        )}
      </div>
    </li>
  )
}

function MoveForm(props: {
  race: Race
  session: Session
  sessions: Session[]
  onSave: (record: SessionRecord) => Promise<boolean>
}) {
  const { race, session, sessions, onSave } = props
  const { record } = session
  const [date, setDate] = useState(record.date)
  const [warnings, setWarnings] = useState<MoveWarnings | null>(null)

  const move = () => onSave({ ...record, date })

  function submit(event: FormEvent) {
    event.preventDefault()
    const found = checkMove(sessions, session.id, date)
    if (found.sameDay.length || found.daysInARow.length) setWarnings(found)
    else void move()
  }

  return (
    <form onSubmit={submit}>
      <label className="field">
        <span>Move to another date</span>
        <input
          type="date"
          required
          min={race.plan?.start}
          max={race.date}
          value={date}
          onChange={(e) => {
            setDate(e.target.value)
            setWarnings(null)
          }}
        />
      </label>
      {warnings ? (
        <div className="panel warn" role="alert">
          {warnings.sameDay.length > 0 && (
            <p>
              {day(date)} already has: {warnings.sameDay.map((s) => s.text).join('; ')}.
            </p>
          )}
          {warnings.daysInARow.length > 0 && (
            <p>
              This makes {warnings.daysInARow.length} running days in a row:{' '}
              {warnings.daysInARow.map(day).join('; ')}.
            </p>
          )}
          <div className="actions">
            <button
              type="button"
              className="button"
              onClick={() => {
                setDate(record.date)
                setWarnings(null)
              }}
            >
              Don't move it
            </button>
            <button type="button" className="button secondary" onClick={move}>
              Move anyway
            </button>
          </div>
        </div>
      ) : (
        <div className="actions">
          <button className="button secondary" disabled={!date || date === record.date}>
            Move
          </button>
        </div>
      )}
    </form>
  )
}

function DetailsForm(props: {
  session: Session
  /** False when an imported run already gives the time, distance and heart rate. */
  askForRun: boolean
  typedRun: Run | null
  onSave: (record: SessionRecord, typed: Run | null) => Promise<boolean>
}) {
  const { session, askForRun, typedRun, onSave } = props
  const { record } = session
  const [effort, setEffort] = useState(record.effort)
  const [pain, setPain] = useState(record.pain)
  const [notes, setNotes] = useState(record.notes)
  const [fields, setFields] = useState<RunFields>(() => ({
    startTime: typedRun ? new Date(typedRun.start).toTimeString().slice(0, 5) : '',
    time: typedRun
      ? [
          Math.floor(typedRun.durationSec / 3600),
          Math.floor((typedRun.durationSec % 3600) / 60),
          typedRun.durationSec % 60,
        ].map(String)
      : ['', '', ''],
    distance: String(Number((typedRun?.distanceKm ?? session.km).toFixed(2))),
    heartRate: typedRun?.avgHeartRate ? String(typedRun.avgHeartRate) : '',
  }))
  const [problem, setProblem] = useState('')
  const day = typedRunDay(record, typedRun, new Date())
  const taken = fields.time.reduce((total, part) => total * 60 + Number(part), 0)
  const pace = taken > 0 && Number(fields.distance) > 0 ? taken / Number(fields.distance) : null

  function submit(event: FormEvent) {
    event.preventDefault()
    const changed = saveNotes(session, { effort, pain, notes })
    if (!askForRun) return void onSave(changed, null)
    const read = readFields(fields, day, new Date())
    setProblem(read.problem)
    if (read.problem) return
    const typed = read.details && makeTypedRun(record, read.details)
    void onSave({ ...changed, runId: typed?.id ?? null }, typed)
  }

  return (
    <form onSubmit={submit}>
      {askForRun && (
        <>
          <label className="field">
            <span>Start time</span>
            <input
              type="time"
              value={fields.startTime}
              onChange={(e) => setFields({ ...fields, startTime: e.target.value })}
            />
          </label>
          <fieldset className="field">
            <legend>Time taken</legend>
            <div className="time">
              {['Hours', 'Minutes', 'Seconds'].map((label, i) => (
                <label key={label}>
                  {label}
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={i === 0 ? 24 : 59}
                    placeholder="0"
                    value={fields.time[i]}
                    onChange={(e) =>
                      setFields({
                        ...fields,
                        time: fields.time.map((t, j) => (j === i ? e.target.value : t)),
                      })
                    }
                  />
                </label>
              ))}
            </div>
          </fieldset>
          <label className="field">
            <span>Distance (km)</span>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              max={500}
              step="any"
              value={fields.distance}
              onChange={(e) => setFields({ ...fields, distance: e.target.value })}
            />
          </label>
          <p className="note" aria-live="polite">
            {pace
              ? `Average pace: ${formatPace(pace)} min/km`
              : 'Enter your start time and time taken to see your average pace and add this to your last 10 runs.'}
          </p>
          <label className="field">
            <span>Average heart rate (bpm, optional)</span>
            <input
              type="number"
              inputMode="numeric"
              value={fields.heartRate}
              onChange={(e) => setFields({ ...fields, heartRate: e.target.value })}
            />
          </label>
        </>
      )}
      {record.status === 'done' && (
        <label className="field">
          <span>Effort</span>
          <select
            value={effort ?? ''}
            onChange={(e) => setEffort(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">Not recorded</option>
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
                {n === 1 ? ' (very easy)' : n === 10 ? ' (as hard as possible)' : ''}
              </option>
            ))}
          </select>
        </label>
      )}
      <fieldset className="field">
        <legend>Any pain?</legend>
        <div className="choices">
          {[true, false].map((value) => (
            <label key={String(value)}>
              <input
                type="radio"
                name={`pain-${session.id}`}
                checked={pain === value}
                onChange={() => setPain(value)}
              />
              {value ? 'Yes' : 'No'}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="field">
        <span>Notes</span>
        <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      {problem && (
        <p className="status error" role="alert">
          {problem}
        </p>
      )}
      <div className="actions">
        <button className="button">Save details</button>
      </div>
    </form>
  )
}
