import { useState, type FormEvent } from 'react'
import { formatWeekday } from './lib/format.ts'
import {
  checkMove, fromDay, originalDate, saveNotes, setStatus, type MoveWarnings, type Session,
} from './lib/plan.ts'
import type { Race, SessionRecord } from './lib/types.ts'

const day = (date: string) => formatWeekday(fromDay(date))

export function SessionRow(props: {
  race: Race
  session: Session
  sessions: Session[]
  today: string
  /** Description of the confirmed imported run, if there is one. */
  linkedRun: string | null
  open: boolean
  onToggle: () => void
  onSave: (record: SessionRecord) => Promise<boolean>
  onSaveDetails: (record: SessionRecord) => Promise<boolean>
}) {
  const { session, today, linkedRun, open, onToggle, onSave } = props
  const { record } = session
  const { status } = record

  const state =
    status === 'done' ? 'Done'
    : status === 'skipped' ? 'Skipped'
    : record.date === today ? 'Today'
    : record.date < today ? 'Not recorded'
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
              <button className="button" onClick={() => onSave(setStatus(record, 'done'))}>
                Done
              </button>
              <button className="button secondary" onClick={() => onSave(setStatus(record, 'skipped'))}>
                Skipped
              </button>
            </div>
            {session.kind !== 'race' && (
              <MoveForm key={record.date} race={props.race} session={session} sessions={props.sessions} onSave={onSave} />
            )}
          </>
        ) : (
          <>
            {linkedRun && <p>Matched to your imported run: {linkedRun}.</p>}
            {status === 'skipped' && (
              <p className="note">Your other sessions stay as they are. Don't add this distance to them.</p>
            )}
            <DetailsForm session={session} onSave={props.onSaveDetails} />
            <div className="actions">
              <button className="button secondary" onClick={() => onSave(setStatus(record, 'planned'))}>
                Undo {status === 'done' ? 'done' : 'skipped'}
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
            <button type="button" className="button" onClick={() => {
              setDate(record.date)
              setWarnings(null)
            }}>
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
  onSave: (record: SessionRecord) => Promise<boolean>
}) {
  const { session, onSave } = props
  const { record } = session
  const [effort, setEffort] = useState(record.effort)
  const [pain, setPain] = useState(record.pain)
  const [notes, setNotes] = useState(record.notes)
  const unchanged = effort === record.effort && pain === record.pain && notes === record.notes

  function submit(event: FormEvent) {
    event.preventDefault()
    void onSave(saveNotes(session, { effort, pain, notes }))
  }

  return (
    <form onSubmit={submit}>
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
      <div className="actions">
        <button className="button" disabled={unchanged}>
          Save details
        </button>
      </div>
    </form>
  )
}
