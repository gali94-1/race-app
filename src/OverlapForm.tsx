import { useState, type FormEvent } from 'react'
import { formatDate } from './lib/format.ts'
import { fromDay } from './lib/plan.ts'
import { byDate } from './lib/races.ts'
import type { Race } from './lib/types.ts'

/** Asks which of two overlapping races to train for. Nothing changes until it is saved. */
export function OverlapForm(props: {
  race: Race
  other: Race
  onAnswer: (activeId: string, asTraining: boolean) => void
}) {
  const [earlier, later] = [props.race, props.other].sort(byDate)
  const [activeId, setActiveId] = useState(props.other.active ? props.other.id : props.race.id)
  const [asTraining, setAsTraining] = useState(earlier.trainingFor === later.id)

  function submit(event: FormEvent) {
    event.preventDefault()
    props.onAnswer(activeId, asTraining)
  }

  return (
    <form onSubmit={submit}>
      <h2 className="race-name">These races overlap</h2>
      <p className="note">
        You would be training for both at once. The app follows one plan at a time, and keeps the
        other one paused.
      </p>

      <fieldset className="field">
        <legend>Which race are you training for now?</legend>
        <div className="choices stacked">
          {[earlier, later].map((race) => (
            <label key={race.id}>
              <input
                type="radio"
                name="active"
                checked={activeId === race.id}
                onChange={() => setActiveId(race.id)}
              />
              {race.name}, {formatDate(fromDay(race.date))}
            </label>
          ))}
        </div>
      </fieldset>

      {earlier.date < later.date && (
        <fieldset className="field">
          <legend>Use the earlier race as training?</legend>
          <div className="choices stacked">
            <label>
              <input
                type="checkbox"
                checked={asTraining}
                onChange={(e) => setAsTraining(e.target.checked)}
              />
              Make {earlier.name} a training run for {later.name}
            </label>
          </div>
          <p className="note">A new plan for {later.name} will use it. Existing plans do not change.</p>
        </fieldset>
      )}

      <div className="actions">
        <button className="button">Save</button>
        <a className="button secondary" href="#/plan">
          Decide later
        </a>
      </div>
    </form>
  )
}
