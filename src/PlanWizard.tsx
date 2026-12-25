import { useState, type FormEvent, type ReactNode } from 'react'
import { HALF_KM, predictTime, readFitness, type Fitness } from './lib/fitness.ts'
import { formatDate, formatPace, formatWeekday } from './lib/format.ts'
import { addDays, fromDay, originalDate, toDay } from './lib/plan.ts'
import { assess, chooseDays, easyPaceFor, weekdayOf, type Answers } from './lib/planner.ts'
import { describeDistance, describeTarget, formatTarget } from './lib/races.ts'
import { rebuildPlan } from './lib/rebuild.ts'
import type { PlannedSession, Race, Saved, SessionRecord } from './lib/types.ts'

type Step = 'start' | 'days' | 'long' | 'fitness' | 'felt' | 'health' | 'preview'
type YesNo = boolean | null

/** Monday to Sunday in this device's language. 4 January 2027 is a Monday. */
const WEEKDAYS = Array.from({ length: 7 }, (_, i) =>
  new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(fromDay(addDays('2027-01-04', i))),
)

const totalKm = (sessions: PlannedSession[]) =>
  sessions.filter((s) => s.kind !== 'race').reduce((sum, s) => sum + s.km, 0)

/** The days an existing plan uses, so a rebuild starts from the same ones. */
function daysFrom(race: Race) {
  const sessions = race.plan?.weeks.flatMap((w) => w.sessions).filter((s) => s.kind !== 'race') ?? []
  const days = race.plan?.days ?? [...new Set(sessions.map((s) => weekdayOf(originalDate(s.id))))].sort()
  const longest = sessions.toSorted((a, b) => b.km - a.km)[0]
  return { days, longDay: race.plan?.longDay ?? (longest ? weekdayOf(originalDate(longest.id)) : null) }
}

/** Asks one question at a time, then shows the plan. Nothing is saved until the end. */
export function PlanWizard(props: {
  race: Race
  saved: Saved
  now: Date
  onSave: (race: Race, records: SessionRecord[]) => void
}) {
  const { saved, now } = props
  const today = toDay(now)
  const isRebuild = props.race.plan !== null
  const before = daysFrom(props.race)

  // An earlier race with its own plan, which this plan could wait for.
  const earlier = saved.races.find(
    (r) =>
      r.active &&
      r.id !== props.race.id &&
      r.plan &&
      r.date >= today &&
      r.date < props.race.date &&
      r.trainingFor !== props.race.id,
  )
  const afterEarlier =
    earlier && addDays(earlier.date, earlier.distanceKm >= 42 ? 15 : earlier.distanceKm >= 21 ? 8 : 3)
  const canWait = !isRebuild && afterEarlier !== undefined && afterEarlier < props.race.date

  const steps: Step[] = [
    ...(canWait ? (['start'] as const) : []),
    'days',
    'long',
    'fitness',
    'felt',
    'health',
    'preview',
  ]
  const [index, setIndex] = useState(0)
  const step = steps[index]

  const [race, setRace] = useState(props.race)
  const [wait, setWait] = useState(true)
  const [days, setDays] = useState<number[]>(before.days)
  const [longDay, setLongDay] = useState<number | null>(before.longDay)
  const [known] = useState(() => readFitness(saved.runs, now))
  const [weekly, setWeekly] = useState(known.weeklyKm?.toFixed(1) ?? '')
  const [perWeek, setPerWeek] = useState(known.runsPerWeek === null ? '' : String(known.runsPerWeek))
  const [longest, setLongest] = useState(known.longestKm?.toFixed(1) ?? '')
  const [pace, setPace] = useState(known.halfPace === null ? ['', ''] : formatPace(known.halfPace).split(':'))
  const [felt, setFelt] = useState<Answers['felt'] | null>(null)
  const [injury, setInjury] = useState<YesNo>(null)
  const [heart, setHeart] = useState<YesNo>(null)
  const [cleared, setCleared] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const [problem, setProblem] = useState('')

  function move(by: number) {
    setProblem('')
    setAccepted(false)
    setIndex(index + by)
    window.scrollTo(0, 0)
  }

  function next(event: FormEvent) {
    event.preventDefault()
    const message = check()
    if (message) setProblem(message)
    else move(1)
  }

  const halfPace = pace[0] === '' && pace[1] === '' ? null : Number(pace[0]) * 60 + Number(pace[1])

  function check(): string {
    if (step === 'days' && days.length < 2) return 'Choose at least two days.'
    if (step === 'long' && (longDay === null || !days.includes(longDay)))
      return 'Choose a day for your long run.'
    if (step === 'fitness' && halfPace !== null && (halfPace < 150 || halfPace > 900)) {
      return 'Enter a pace between 2:30 and 15:00, or leave both boxes empty.'
    }
    if (step === 'felt' && felt === null) return 'Choose the answer that fits best.'
    if (step === 'health') {
      if (injury === null || heart === null) return 'Answer both questions.'
      if (heart && !cleared) return 'Please see a doctor first. You can come back to this plan at any time.'
    }
    return ''
  }

  const field = (legend: string, children: ReactNode) => (
    <fieldset className="field">
      <legend>{legend}</legend>
      <div className="choices stacked">{children}</div>
    </fieldset>
  )
  const radio = (name: string, label: string, checked: boolean, onChange: () => void) => (
    <label key={label}>
      <input type="radio" name={name} checked={checked} onChange={onChange} />
      {label}
    </label>
  )

  const titles: Record<Step, string> = {
    start: 'When should this plan start?',
    days: 'Which days can you run?',
    long: 'Which day suits your long run?',
    fitness: 'Is this your running now?',
    felt: 'How did your longest recent run feel?',
    health: 'How is your health?',
    preview: isRebuild ? 'Check the changes' : 'Check your plan',
  }

  return (
    <div>
      <a className="back" href={`#/plan/${race.id}`}>
        Cancel
      </a>
      <p className="note">
        {race.name}.{' '}
        {step === 'preview' ? 'Nothing is saved yet.' : `Question ${index + 1} of ${steps.length - 1}`}
      </p>
      <h2 className="race-name">{titles[step]}</h2>

      {step !== 'preview' ? (
        <form onSubmit={next}>
          {step === 'start' &&
            field(`${earlier!.name} is on ${formatDate(fromDay(earlier!.date))}`, [
              radio('start', `After it, with a rest first: ${formatDate(fromDay(afterEarlier!))}`, wait, () =>
                setWait(true),
              ),
              radio('start', 'Tomorrow', !wait, () => setWait(false)),
            ])}

          {step === 'days' && (
            <>
              {field(
                'Days you are free',
                WEEKDAYS.map((name, i) => (
                  <label key={name}>
                    <input
                      type="checkbox"
                      checked={days.includes(i)}
                      onChange={(e) =>
                        setDays(e.target.checked ? [...days, i].sort() : days.filter((d) => d !== i))
                      }
                    />
                    {name}
                  </label>
                )),
              )}
              <p className="note">
                You won't run on all of them. The plan never has more than two running days in a row.
              </p>
            </>
          )}

          {step === 'long' &&
            field(
              'Long run day',
              days.map((d) => radio('long', WEEKDAYS[d], longDay === d, () => setLongDay(d))),
            )}

          {step === 'fitness' && (
            <>
              <FitnessNote known={known} saved={saved} today={today} />
              {(
                [
                  ['Average distance per week (km)', weekly, setWeekly, 300],
                  ['Runs per week', perWeek, setPerWeek, 14],
                  ['Longest run in the last 30 days (km)', longest, setLongest, 100],
                ] as const
              ).map(([label, value, set, max]) => (
                <label className="field" key={label}>
                  <span>{label}</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    required
                    min={0}
                    max={max}
                    step="any"
                    value={value}
                    onChange={(e) => set(e.target.value)}
                  />
                </label>
              ))}
              <fieldset className="field">
                <legend>Half marathon pace you could run now (min/km)</legend>
                <div className="time two">
                  {['Minutes', 'Seconds'].map((label, i) => (
                    <label key={label}>
                      {label}
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={59}
                        value={pace[i]}
                        onChange={(e) => setPace(pace.map((p, j) => (j === i ? e.target.value : p)))}
                      />
                    </label>
                  ))}
                </div>
              </fieldset>
              <p className="note">
                {halfPace && halfPace >= 150 && halfPace <= 900
                  ? `Your easy pace would be ${easyPaceFor(halfPace)} min/km. `
                  : ''}
                Leave the pace empty if you don't know it.
              </p>
            </>
          )}

          {step === 'felt' &&
            field(
              'Your longest run in the last 30 days',
              [
                radio('felt', 'Easy. I could have kept going', felt === 'easy', () => setFelt('easy')),
                radio('felt', 'Fine. Tiring, but OK', felt === 'ok', () => setFelt('ok')),
                radio('felt', 'Hard. I struggled to finish', felt === 'hard', () => setFelt('hard')),
                radio('felt', "I haven't done one", false, () => setFelt('ok')),
              ].slice(0, Number(longest) > 0 ? 3 : 4),
            )}

          {step === 'health' && (
            <>
              {field('Do you have an injury, or pain when you run?', [
                radio('injury', 'Yes', injury === true, () => setInjury(true)),
                radio('injury', 'No', injury === false, () => setInjury(false)),
              ])}
              {injury && (
                <div className="panel warn">
                  <p>
                    Your plan will have no faster sessions. See a physiotherapist or GP before you start, and
                    don't run through pain.
                  </p>
                </div>
              )}
              {field('Have you had chest pain or fainting, or do you have a heart condition?', [
                radio('heart', 'Yes', heart === true, () => setHeart(true)),
                radio('heart', 'No', heart === false, () => {
                  setHeart(false)
                  setCleared(false)
                }),
              ])}
              {heart && (
                <div className="panel warn">
                  <h3>Talk to a doctor first</h3>
                  <p>
                    The app won't make a plan until a doctor has cleared you to run. If you have chest pain
                    now, call the emergency services.
                  </p>
                  <div className="choices stacked">
                    <label>
                      <input
                        type="checkbox"
                        checked={cleared}
                        onChange={(e) => setCleared(e.target.checked)}
                      />
                      A doctor has cleared me to run
                    </label>
                  </div>
                </div>
              )}
              <p className="note">
                These answers are not saved. If anything else about your health worries you, talk to a GP
                before you start.
              </p>
            </>
          )}

          {problem && (
            <p className="status error" role="alert">
              {problem}
            </p>
          )}
          <div className="actions">
            <button className="button">Next</button>
            {index > 0 && (
              <button type="button" className="button secondary" onClick={() => move(-1)}>
                Back
              </button>
            )}
          </div>
        </form>
      ) : (
        <Preview
          race={race}
          answers={{
            start: isRebuild ? today : canWait && wait ? afterEarlier : addDays(today, 1),
            days,
            longDay: longDay!,
            felt: felt!,
            injury: injury!,
            fitness: {
              weeklyKm: Number(weekly),
              runsPerWeek: Number(perWeek),
              longestKm: Number(longest),
              halfPace,
            },
          }}
          saved={saved}
          today={today}
          accepted={accepted}
          onChangeRace={(changes) => {
            setRace({ ...race, ...changes })
            window.scrollTo(0, 0)
          }}
          onAccept={() => {
            setRace({ ...race, targetSec: null })
            setAccepted(true)
            window.scrollTo(0, 0)
          }}
          onBack={() => move(-1)}
          onSave={props.onSave}
        />
      )}
    </div>
  )
}

function FitnessNote({ known, saved, today }: { known: Fitness; saved: Saved; today: string }) {
  const latest = saved.runs.at(-1)
  if (!latest || (known.weeklyKm === null && known.longestKm === null)) {
    return (
      <p>There are no recent runs to go by, so enter your best guess. Use 0 if you haven't been running.</p>
    )
  }
  const isOld = toDay(latest.start) < addDays(today, -7)
  return (
    <>
      <p>From your imported runs. Correct anything that is wrong, because your plan starts from here.</p>
      <p className="note">
        Weekly figures are from the last 4 complete weeks. Your pace is estimated from your best run of 5 km
        or more in the last 90 days, so it may be too slow if you only ran easily.
        {isOld && ` Your latest imported run was on ${formatDate(latest.start)}, so newer runs are missing.`}
      </p>
    </>
  )
}

function Preview(props: {
  race: Race
  answers: Answers
  saved: Saved
  today: string
  accepted: boolean
  onChangeRace: (changes: Partial<Race>) => void
  onAccept: () => void
  onBack: () => void
  onSave: (race: Race, records: SessionRecord[]) => void
}) {
  const { race, answers, saved, today, accepted } = props
  const isRebuild = race.plan !== null
  const training = saved.races.filter(
    (r) => r.trainingFor === race.id && r.date >= answers.start && r.date < race.date,
  )
  const result = assess(race, answers, training)
  const change = rebuildPlan(race, saved.records, result.plan, today)
  const blocked = result.problems.length > 0 && !accepted
  const { halfPace } = answers.fitness
  const runDays = chooseDays(answers.days, answers.longDay, 7).length

  if (blocked) {
    return (
      <div>
        <div className="panel warn">
          {result.problems.map((text) => (
            <p key={text}>{text}</p>
          ))}
          <p>The app won't squeeze in extra training to make up for it. You can:</p>
          <div className="actions stacked">
            {result.laterDate && (
              <button className="button" onClick={() => props.onChangeRace({ date: result.laterDate! })}>
                Move the race to {formatDate(fromDay(result.laterDate))}
              </button>
            )}
            {result.easierTarget !== null && (
              <button
                className="button secondary"
                onClick={() => props.onChangeRace({ targetSec: result.easierTarget })}
              >
                Aim for {formatTarget(result.easierTarget)}
              </button>
            )}
            <button className="button secondary" onClick={props.onAccept}>
              {result.tooSoon ? 'Keep the date and finish comfortably' : 'Finish comfortably instead'}
            </button>
          </div>
        </div>
        <p className="note">
          {result.laterDate && 'A later date only helps if there is a race you can enter then. '}
          Nothing is saved until you save the plan.
        </p>
        <div className="actions">
          <button className="button secondary" onClick={props.onBack}>
            Back
          </button>
        </div>
      </div>
    )
  }

  const { plan } = change
  const newWeeks = result.plan.weeks
  const list = (sessions: { id: string; text: string }[], date: (s: { id: string }) => string) => (
    <ul className="changes">
      {sessions.map((s) => (
        <li key={s.id}>
          <span>{formatWeekday(fromDay(date(s)))}</span> <span>{s.text}</span>
        </li>
      ))}
    </ul>
  )
  const removedDate = new Map(change.removed.map((s) => [s.id, s.record.date]))

  return (
    <div>
      <p>
        {formatDate(fromDay(race.date))}. {describeDistance(race)}. {describeTarget(race)}.
      </p>
      {result.problems.length > 0 && (
        <div className="panel warn">
          <p>
            Your longest training run will be {result.longestKm} km, which is short for this race. A later
            race would be safer. If you go ahead, start slowly and take walking breaks.
          </p>
        </div>
      )}
      {answers.injury && (
        <div className="panel warn">
          <p>
            No faster sessions, because you have an injury or pain. See a physiotherapist or GP before you
            start.
          </p>
        </div>
      )}
      {result.notes.map((note) => (
        <p className="note" key={note}>
          {note}
        </p>
      ))}

      <dl className="stats">
        <div>
          <dt>Longest training run</dt>
          <dd className="value">
            {result.longestKm} <small>km</small>
          </dd>
        </div>
        <div>
          <dt>Biggest week</dt>
          <dd className="value">
            {Math.max(0, ...newWeeks.map((w) => totalKm(w.sessions)))} <small>km</small>
          </dd>
          <dd className="detail">You run {Number(answers.fitness.weeklyKm?.toFixed(1))} km a week now.</dd>
        </div>
        <div>
          <dt>Easy pace</dt>
          <dd className="value">
            {plan.easyPace || 'By feel'} {plan.easyPace && <small>min/km</small>}
          </dd>
          <dd className="detail">Easy enough to talk.</dd>
        </div>
        {plan.racePace && (
          <div>
            <dt>Race pace</dt>
            <dd className="value">
              {plan.racePace} <small>min/km</small>
            </dd>
            {halfPace !== null && (
              <dd className="detail">
                Your runs suggest about{' '}
                {formatPace(predictTime(halfPace * HALF_KM, HALF_KM, race.distanceKm) / race.distanceKm)}{' '}
                min/km today.
              </dd>
            )}
          </div>
        )}
      </dl>
      {runDays < answers.days.length && (
        <p className="note">Some free days are left out, to keep rest between runs.</p>
      )}

      {isRebuild && (
        <section className="plan-week">
          <h3>What changes</h3>
          <p className="note">
            {change.kept.length} past, recorded or noted sessions are kept. {change.same.length} future
            sessions stay the same.
          </p>
          <h4>Removed: {change.removed.length}</h4>
          {list(change.removed, (s) => removedDate.get(s.id)!)}
          <h4>New: {change.added.length}</h4>
          {list(change.added, (s) => originalDate(s.id))}
        </section>
      )}

      {!isRebuild &&
        plan.weeks.map((week) => (
          <section className="plan-week" key={week.monday}>
            <h3>
              {week.name}
              {totalKm(week.sessions) > 0 && `, ${totalKm(week.sessions)} km`}
              {week.name === 'Race week' && totalKm(week.sessions) > 0 && ' before the race'}
            </h3>
            <ul>
              {week.sessions.map((s) => (
                <li className="preview-row" key={s.id}>
                  <span>{formatWeekday(fromDay(originalDate(s.id)))}</span>
                  <span>
                    {s.text}
                    {s.optional && <small>Optional</small>}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}

      <div className="actions save-plan">
        <button className="button" onClick={() => props.onSave({ ...race, plan }, change.records)}>
          {isRebuild ? 'Save these changes' : 'Save plan'}
        </button>
        <button className="button secondary" onClick={props.onBack}>
          Back
        </button>
      </div>
      <p className="note">General training guidance, not medical advice.</p>
    </div>
  )
}
