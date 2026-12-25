import type { ReactNode } from 'react'
import { formatDate, formatPace, formatShortDate } from './lib/format.ts'
import { buildDashboard } from './lib/stats.ts'
import { isTyped } from './lib/typedRuns.ts'
import type { Run } from './lib/types.ts'
import { WeekChart } from './WeekChart.tsx'

/** Says which runs a number leaves out, or nothing if it leaves out none. */
const leftOut = (count: number) =>
  count === 0 ? '' : ` Leaves out ${count} ${count === 1 ? 'run' : 'runs'} with no distance recorded.`

function Stat(props: { label: string; value: string | null; unit: string; children: ReactNode }) {
  return (
    <div>
      <dt>{props.label}</dt>
      {props.value === null ? (
        <dd className="value none">No data</dd>
      ) : (
        <dd className="value">
          {props.value} <small>{props.unit}</small>
        </dd>
      )}
      <dd className="detail">{props.children}</dd>
    </div>
  )
}

export function Dashboard({ runs, now }: { runs: Run[]; now: Date }) {
  const { weeks, lastFourWeeks: four, last30Days: month, last90Days } = buildDashboard(runs, now)
  const { longest } = month
  const latest = runs.findLast((run) => !isTyped(run.id))
  const hasTyped = runs.some((run) => isTyped(run.id))
  const { fastest } = last90Days
  const fourTotal = four.runsByWeek.reduce((a, b) => a + b, 0)
  const noDistance =
    month.runs === 0
      ? 'No runs in the last 30 days.'
      : 'None of your runs in the last 30 days has a distance recorded.'

  return (
    <div className="dashboard">
      {latest && (
        <p className="note">
          Latest imported run: {formatDate(latest.start)}. Runs after your last export are missing
          until you import a new one{hasTyped && ' or type them in'}.
        </p>
      )}

      <section aria-labelledby="weeks-title">
        <h2 id="weeks-title">Distance per week (km)</h2>
        <WeekChart weeks={weeks} />
        <p className="note">
          Weeks run Monday to Sunday. The dashed bar is this week, which is not finished.
          {leftOut(weeks.reduce((total, week) => total + week.withoutDistance, 0))}
        </p>
      </section>

      <section aria-labelledby="four-title">
        <h2 id="four-title">Last 4 complete weeks</h2>
        <p className="note">
          {formatShortDate(four.start)} to {formatShortDate(four.end)}
        </p>
        <dl className="stats">
          <Stat label="Average weekly distance" value={four.averageKm?.toFixed(1) ?? null} unit="km">
            {four.averageKm === null
              ? 'None of these runs has a distance recorded.'
              : `Weeks with no runs count as 0 km.${leftOut(four.withoutDistance)}`}
          </Stat>
          <Stat label="Runs per week" value={String(four.averageRuns)} unit="average">
            {fourTotal} in total. Each week, oldest first: {four.runsByWeek.join(', ')}.
          </Stat>
        </dl>
      </section>

      <section aria-labelledby="month-title">
        <h2 id="month-title">Last 30 days</h2>
        <dl className="stats">
          <Stat label="Longest run" value={longest?.distanceKm?.toFixed(2) ?? null} unit="km">
            {longest ? `${formatDate(longest.start)}.${leftOut(month.withoutDistance)}` : noDistance}
          </Stat>
          <Stat
            label="Average pace"
            value={month.secondsPerKm === null ? null : formatPace(month.secondsPerKm)}
            unit="min/km"
          >
            {month.secondsPerKm === null
              ? noDistance
              : `Total time divided by total distance.${leftOut(month.withoutDistance)}`}
          </Stat>
        </dl>
      </section>

      <section aria-labelledby="quarter-title">
        <h2 id="quarter-title">Last 90 days</h2>
        <dl className="stats">
          <Stat
            label="Fastest pace, 5 km or more"
            value={fastest ? formatPace(fastest.secondsPerKm) : null}
            unit="min/km"
          >
            {fastest
              ? `${fastest.run.distanceKm!.toFixed(2)} km on ${formatDate(fastest.run.start)}. Average pace for the whole run.`
              : 'No runs of 5 km or more with a recorded distance.'}
          </Stat>
        </dl>
      </section>
    </div>
  )
}
