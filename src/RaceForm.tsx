import { useState, type FormEvent } from 'react'
import { RACE_TYPES } from './lib/races.ts'
import type { Race, RaceType } from './lib/types.ts'

/** Splits a target into hours, minutes and seconds for the three boxes. */
const split = (seconds: number | null) =>
  seconds === null
    ? ['', '', '']
    : [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60].map(String)

/** Adds a race, or edits one when `race` is given. */
export function RaceForm(props: {
  race: Race | null
  today: string
  onSave: (race: Race) => void
}) {
  const { race, today } = props
  const [name, setName] = useState(race?.name ?? '')
  const [date, setDate] = useState(race?.date ?? '')
  const [type, setType] = useState<RaceType>(race?.type ?? '5k')
  const [customKm, setCustomKm] = useState(race?.type === 'custom' ? String(race.distanceKm) : '')
  const [hasTarget, setHasTarget] = useState(race ? race.targetSec !== null : false)
  const [time, setTime] = useState(split(race?.targetSec ?? null))
  const [problem, setProblem] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    const [hours, minutes, seconds] = time.map(Number)
    const targetSec = hasTarget ? hours * 3600 + minutes * 60 + seconds : null
    if (!name.trim()) return setProblem('Give the race a name.')
    if (targetSec === 0) return setProblem('Enter your target time, or choose to finish comfortably.')
    props.onSave({
      id: race?.id ?? crypto.randomUUID(),
      name: name.trim(),
      date,
      type,
      distanceKm: RACE_TYPES.find((t) => t.type === type)!.km ?? Number(customKm),
      targetSec,
      active: race?.active ?? false,
      trainingFor: race?.trainingFor ?? null,
      plan: race?.plan ?? null,
    })
  }

  return (
    <form onSubmit={submit}>
      <a className="back" href={race ? `#/plan/${race.id}` : '#/plan'}>
        Cancel
      </a>
      <h2 className="race-name">{race ? `Edit ${race.name}` : 'Add a race'}</h2>
      {race?.plan && <p className="note">Your sessions stay as they are until you choose to rebuild them. If you change the date, the race
          itself moves with it.</p>}

      <label className="field">
        <span>Name</span>
        <input type="text" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
      </label>

      <label className="field">
        <span>Date</span>
        <input
          type="date"
          required
          // A race that has already happened can still have its name corrected.
          min={race && race.date < today ? undefined : today}
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
      </label>

      <label className="field">
        <span>Distance</span>
        <select value={type} onChange={(e) => setType(e.target.value as RaceType)}>
          {RACE_TYPES.map((t) => (
            <option key={t.type} value={t.type}>
              {t.label}
            </option>
          ))}
        </select>
      </label>
      {type === 'custom' && (
        <label className="field">
          <span>Distance in km</span>
          <input
            type="number"
            inputMode="decimal"
            required
            min={1}
            max={500}
            step="any"
            value={customKm}
            onChange={(e) => setCustomKm(e.target.value)}
          />
        </label>
      )}

      <fieldset className="field">
        <legend>Goal</legend>
        <div className="choices stacked">
          <label>
            <input type="radio" name="goal" checked={!hasTarget} onChange={() => setHasTarget(false)} />
            Finish comfortably
          </label>
          <label>
            <input type="radio" name="goal" checked={hasTarget} onChange={() => setHasTarget(true)} />
            Target time
          </label>
        </div>
      </fieldset>
      {hasTarget && (
        <div className="field time">
          {['Hours', 'Minutes', 'Seconds'].map((label, i) => (
            <label key={label}>
              {label}
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={i === 0 ? 99 : 59}
                placeholder="0"
                value={time[i]}
                onChange={(e) => setTime(time.map((t, j) => (j === i ? e.target.value : t)))}
              />
            </label>
          ))}
        </div>
      )}

      {problem && (
        <p className="status error" role="alert">
          {problem}
        </p>
      )}
      <div className="actions">
        <button className="button">{race ? 'Save changes' : 'Next'}</button>
      </div>
    </form>
  )
}
