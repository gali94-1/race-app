import { formatDate, formatDuration, formatTime } from './lib/format.ts'
import type { Run } from './lib/types.ts'

export function RunList({ runs }: { runs: Run[] }) {
  return (
    <section aria-labelledby="runs-title">
      <h2 id="runs-title">Last 10 runs</h2>
      <ul className="runs">
        {runs.map((run) => (
          <li key={run.id}>
            <div className="when">
              <time dateTime={new Date(run.start).toISOString()}>{formatDate(run.start)}</time>
              <span>{formatTime(run.start)}</span>
            </div>
            <dl>
              <div className="distance">
                <dt>Distance</dt>
                <dd>{run.distanceKm === null ? 'Not recorded' : <>{run.distanceKm.toFixed(2)} <small>km</small></>}</dd>
              </div>
              <div>
                <dt>Duration</dt>
                <dd>{formatDuration(run.durationSec)}</dd>
              </div>
              <div>
                <dt>Avg heart rate</dt>
                <dd>{run.avgHeartRate === null ? 'Not recorded' : <>{Math.round(run.avgHeartRate)} <small>bpm</small></>}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </section>
  )
}
