import type { Progress } from './lib/progress.ts'

const km = (n: number) => String(Number(n.toFixed(1)))

/** Uses spans, because in the race list it sits inside a link. */
export function ProgressBar({ progress, label }: { progress: Progress; label: string }) {
  const { percent, doneKm, totalKm } = progress
  return (
    <span className="progress">
      <span
        className="track"
        role="progressbar"
        aria-label={label}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span className="fill" style={{ width: `${percent}%` }} />
      </span>
      <span className="percent">{percent}%</span>
      <span className="note">
        {km(doneKm)} of {km(totalKm)} km
      </span>
    </span>
  )
}
