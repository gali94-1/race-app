import { formatShortDate } from './lib/format.ts'
import type { Week } from './lib/stats.ts'

function describe(week: Week) {
  const dates = `${formatShortDate(week.start)} to ${formatShortDate(week.end)}`
  const distance =
    week.distanceKm === null ? 'distance not recorded' : `${week.distanceKm.toFixed(1)} km`
  const runs = week.runs === 0 ? 'no runs' : `${week.runs} ${week.runs === 1 ? 'run' : 'runs'}`
  return `${dates}: ${distance}, ${runs}${week.complete ? '' : ', week not finished'}`
}

export function WeekChart({ weeks }: { weeks: Week[] }) {
  const longest = Math.max(...weeks.map((week) => week.distanceKm ?? 0))

  return (
    <ol className="chart">
      {weeks.map((week) => {
        const km = week.distanceKm
        return (
          <li
            key={week.start.getTime()}
            className={week.complete ? undefined : 'incomplete'}
            title={describe(week)}
          >
            <span className="sr-only">{describe(week)}</span>
            <div aria-hidden="true">
              <div className="plot">
                <span>{km === null ? 'n/a' : km === 0 ? '0' : km.toFixed(1)}</span>
                {/* 88% leaves room for the number above the tallest bar. */}
                {km ? <div className="bar" style={{ height: `${(km / longest) * 88}%` }} /> : null}
              </div>
              <span className="week">{week.complete ? formatShortDate(week.start) : 'This week'}</span>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
