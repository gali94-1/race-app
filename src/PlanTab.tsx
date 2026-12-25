import { useState } from 'react'
import { deleteRace, saveRaces } from './lib/db.ts'
import { formatDate } from './lib/format.ts'
import { daysBetween, fromDay, toDay } from './lib/plan.ts'
import {
  answerOverlap, byDate, describeDistance, describeTarget, overlappingRace, putRace, setActive,
} from './lib/races.ts'
import type { Race, Saved } from './lib/types.ts'
import { OverlapForm } from './OverlapForm.tsx'
import { RaceForm } from './RaceForm.tsx'
import { RaceScreen } from './RaceScreen.tsx'

const go = (path = '') => {
  window.location.hash = `#/plan${path}`
}

/** Chooses between the race list and the screens for one race, using the address. */
export function PlanTab(props: {
  saved: Saved
  now: Date
  hash: string
  onSaved: () => Promise<void>
}) {
  const { saved, now, onSaved } = props
  const { races } = saved
  const [failed, setFailed] = useState(false)
  const today = toDay(now)
  const [, , id, action] = props.hash.split('/')
  const race = races.find((r) => r.id === id)

  /** Saves a change, then moves on. If saving fails, stays here and says so. */
  async function save(change: () => Promise<void>, next: () => void) {
    try {
      await change()
      await onSaved()
      setFailed(false)
      next()
    } catch {
      setFailed(true)
    }
  }

  function saveRace(edited: Race) {
    const updated = putRace(races, edited, today)
    const isNewDate = race?.date !== edited.date
    const ask = isNewDate && overlappingRace(edited, updated, today)
    void save(() => saveRaces(updated), () => go(`/${edited.id}${ask ? '/choose' : ''}`))
  }

  function makeActive(chosen: Race) {
    if (overlappingRace(chosen, races, today)?.active) go(`/${chosen.id}/choose`)
    else void save(() => saveRaces(setActive(races, chosen.id)), () => {})
  }

  const other = race && overlappingRace(race, races, today)

  return (
    <>
      {failed && (
        <p className="error" role="alert">
          That change could not be saved. Check that your device has free space, then try again.
        </p>
      )}
      {id === 'new' ? (
        <RaceForm key="new" race={null} today={today} onSave={saveRace} />
      ) : !race ? (
        <RaceList races={races} today={today} />
      ) : action === 'edit' ? (
        <RaceForm key={race.id} race={race} today={today} onSave={saveRace} />
      ) : action === 'choose' && other ? (
        <OverlapForm
          key={race.id}
          race={race}
          other={other}
          onAnswer={(activeId, asTraining) =>
            save(
              () => saveRaces(answerOverlap(races, race, other, activeId, asTraining)),
              () => go(`/${race.id}`),
            )
          }
        />
      ) : (
        <RaceScreen
          key={race.id}
          race={race}
          trainingFor={races.find((r) => r.id === race.trainingFor)?.name ?? null}
          runs={saved.runs}
          records={saved.records}
          now={now}
          onSaved={onSaved}
          onMakeActive={() => makeActive(race)}
          onDelete={() => save(() => deleteRace(race.id), go)}
        />
      )}
    </>
  )
}

function RaceList({ races, today }: { races: Race[]; today: string }) {
  const upcoming = races.filter((r) => r.date >= today)
  const past = races.filter((r) => r.date < today)
  const sorted = [...upcoming.sort(byDate), ...past.sort(byDate).reverse()]

  return (
    <section aria-labelledby="races-title">
      <h2 id="races-title">Your races</h2>
      {races.length === 0 && <p className="note">Add a race to start training for it.</p>}
      {upcoming.length > 0 && !races.some((r) => r.active) && (
        <p className="note">No race is active. Open the one you are training for to make it active.</p>
      )}
      <ul className="races">
        {sorted.map((race) => {
          const days = daysBetween(today, race.date)
          const later = races.find((r) => r.id === race.trainingFor)
          return (
            <li key={race.id}>
              <a href={`#/plan/${race.id}`}>
                <span className="name">{race.name}</span>
                <span className={race.active && days >= 0 ? 'state active' : 'state'}>
                  {days < 0 ? 'Past' : race.active ? 'Active' : 'Paused'}
                </span>
                <span className="note">
                  {formatDate(fromDay(race.date))}
                  {days === 0 ? ', today' : days > 0 && `, ${days} ${days === 1 ? 'day' : 'days'} to go`}
                </span>
                <span className="note">
                  {describeDistance(race)}. {describeTarget(race)}.
                  {later && ` Training run for ${later.name}.`}
                </span>
              </a>
            </li>
          )
        })}
      </ul>
      <a className="button" href="#/plan/new">
        Add a race
      </a>
    </section>
  )
}
