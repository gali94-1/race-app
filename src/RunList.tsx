import type { Run } from './lib/types.ts'

const dateFormat = new Intl.DateTimeFormat(undefined, {
  weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
})
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })

function formatDuration(totalSeconds: number) {
  const s = Math.round(totalSeconds)
  const two = (n: number) => String(n).padStart(2, '0')
  const hours = Math.floor(s / 3600)
  const minutes = Math.floor((s % 3600) / 60)
  return hours ? `${hours}:${two(minutes)}:${two(s % 60)}` : `${minutes}:${two(s % 60)}`
}

export function RunList({ runs }: { runs: Run[] }) {
  return (
    <section aria-labelledby="runs-title">
      <h2 id="runs-title">Last 10 runs</h2>
      {runs.length === 0 ? (
        <p className="empty">No runs yet. Import your Apple Health export to see them here.</p>
      ) : (
        <ul className="runs">
          {runs.map((run) => (
            <li key={run.id}>
              <div className="when">
                <time dateTime={new Date(run.start).toISOString()}>{dateFormat.format(run.start)}</time>
                <span>{timeFormat.format(run.start)}</span>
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
      )}
    </section>
  )
}
