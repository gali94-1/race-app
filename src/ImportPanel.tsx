import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import type { WorkerMessage } from './lib/types.ts'

type Status = { type: 'idle' } | WorkerMessage

const plural = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'run' : 'runs'}`

export function ImportPanel({ onImported }: { onImported: () => void }) {
  const [status, setStatus] = useState<Status>({ type: 'idle' })
  const worker = useRef<Worker | null>(null)

  useEffect(() => () => worker.current?.terminate(), [])

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = '' // lets the same file be chosen again
    if (!file) return

    setStatus({ type: 'progress', fraction: 0, runsFound: 0 })
    // Ask the browser not to clear saved runs when space is low.
    navigator.storage?.persist?.().catch(() => {})

    const w = new Worker(new URL('./import.worker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    w.onmessage = ({ data }: MessageEvent<WorkerMessage>) => {
      setStatus(data)
      if (data.type === 'progress') return
      w.terminate()
      if (data.type === 'done') onImported()
    }
    w.onerror = () => {
      setStatus({ type: 'error', message: 'The import could not start. Reload the page and try again.' })
      w.terminate()
    }
    w.postMessage(file)
  }

  const busy = status.type === 'progress'

  return (
    <section className="import" aria-labelledby="import-title">
      <h2 id="import-title">Import from Apple Health</h2>
      <p>Choose your export.zip. It is read on this device and never uploaded.</p>

      <label className={busy ? 'button disabled' : 'button'}>
        {busy ? 'Importing…' : 'Choose export.zip'}
        <input type="file" accept=".zip,application/zip" onChange={choose} disabled={busy} />
      </label>

      {status.type === 'progress' && (
        <div className="status">
          <progress value={status.fraction} aria-label="Import progress" />
          <p>
            {Math.floor(status.fraction * 100)}% read, {plural(status.runsFound)} found. Keep this
            page open.
          </p>
        </div>
      )}
      {status.type === 'done' && (
        <p className="status" role="status">
          {status.found === 0
            ? 'Import finished, but there are no running workouts in this export.'
            : `Import finished: ${plural(status.found)} found, ${status.added.toLocaleString()} new.`}
        </p>
      )}
      {status.type === 'error' && (
        <p className="status error" role="alert">
          {status.message}
        </p>
      )}

      <details>
        <summary>How do I get export.zip?</summary>
        <ol>
          <li>On your iPhone, open the Health app.</li>
          <li>Tap your picture or initials at the top right.</li>
          <li>Scroll down and tap Export All Health Data.</li>
          <li>Save the zip somewhere this device can open it.</li>
        </ol>
      </details>
    </section>
  )
}
