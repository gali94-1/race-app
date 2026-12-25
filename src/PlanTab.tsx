import { useState } from 'react'
import { deleteRace, savePlan, saveRaces } from './lib/db.ts'
import { formatDate } from './lib/format.ts'
import { buildSessions, daysBetween, fromDay, toDay } from './lib/plan.ts'
import { MAX_PLAN_KM } from './lib/planner.ts'
import {
  answerOverlap,
  byDate,
  describeDistance,
  describeTarget,
  overlappingRace,
  putRace,
  setActive,
} from './lib/races.ts'
import type { Race, Run, Saved } from './lib/types.ts'
import { OverlapForm } from './OverlapForm.tsx'
import { PlanWizard } from './PlanWizard.tsx'
import { RaceForm } from './RaceForm.tsx'
import { RaceScreen } from './RaceScreen.tsx'

const go = (path = '') => {
  window.location.hash = `#/plan${path}`
}

/** A plan needs a race that is still to come, up to marathon distance. */
const canPlan = (race: Race, today: string) => race.date > today && race.distanceKm <= MAX_PLAN_KM

/** Chooses between the race list and the screens for one race, using the address. */
export function PlanTab(props: {
  saved: Saved
  /** The runs to count, without possible duplicates. */
  counted: Run[]
  now: Date
  hash: string
  onSaved: () => Promise<void>
}) {
  const { saved, now, onSaved } = props
  const { races } = saved
  const [failed, setFailed] = useState(false)
  const today = toDay(now)
  const [, , id, action, afterChoice] = props.hash.split('/')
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
    const isChanged =
      race !== undefined &&
      (isNewDate || race.distanceKm !== edited.distanceKm || race.targetSec !== edited.targetSec)

    // After saving: the overlap question if needed, then making or changing the plan.
    const step = edited.plan
      ? isChanged && canPlan(edited, today)
        ? 'changed'
        : ''
      : canPlan(edited, today)
        ? 'create'
        : ''
    const path = [edited.id, ask && 'choose', step].filter(Boolean).join('/')

    // The race itself always follows its date. Other sessions wait for you to decide.
    const raceDay = buildSessions(edited, saved.records).find((s) => s.kind === 'race')
    const moved =
      raceDay && isNewDate && raceDay.record.status === 'planned'
        ? [{ ...raceDay.record, date: edited.date }]
        : []
    void save(
      () => saveRaces(updated, moved),
      () => go(`/${path}`),
    )
  }

  function makeActive(chosen: Race) {
    if (overlappingRace(chosen, races, today)?.active) go(`/${chosen.id}/choose`)
    else
      void save(
        () => saveRaces(setActive(races, chosen.id)),
        () => {},
      )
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
              () => go(`/${[race.id, afterChoice].filter(Boolean).join('/')}`),
            )
          }
        />
      ) : action === 'changed' && race.plan ? (
        <section>
          <h2 className="race-name">Change the plan too?</h2>
          <p>
            Your race details are saved. Your sessions were planned for the old details, and they have not
            changed.
          </p>
          <div className="actions stacked">
            <a className="button" href={`#/plan/${race.id}`}>
              Keep my sessions
            </a>
            <a className="button secondary" href={`#/plan/${race.id}/create`}>
              Rebuild future sessions
            </a>
          </div>
          <p className="note">
            Rebuilding shows you every change first. Past and recorded sessions are always kept.
          </p>
        </section>
      ) : action === 'create' && canPlan(race, today) ? (
        <PlanWizard
          key={race.id}
          race={race}
          saved={{ ...saved, runs: props.counted }}
          now={now}
          onSave={(planned, kept) =>
            save(
              () => savePlan(putRace(races, planned, today), planned.id, kept),
              () => go(`/${planned.id}`),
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
          canPlan={canPlan(race, today)}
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
