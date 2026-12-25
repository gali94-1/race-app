import { useState, type ChangeEvent } from 'react'
import { BackupError, makeBackup, parseBackup, type Backup } from './lib/backup.ts'
import { restoreAll } from './lib/db.ts'
import { formatDate, formatTime } from './lib/format.ts'
import { toDay } from './lib/plan.ts'
import type { Saved } from './lib/types.ts'

const count = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`
const contents = ({ runs, races, records }: Saved) =>
  `${count(runs.length, 'run', 'runs')}, ${count(races.length, 'race', 'races')} and ${count(records.length, 'plan entry', 'plan entries')}`

export function BackupPanel({ saved, onRestored }: { saved: Saved; onRestored: () => Promise<void> }) {
  const [waiting, setWaiting] = useState<Backup | null>(null)
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)

  async function save() {
    const now = new Date()
    const text = JSON.stringify(makeBackup(saved, now))
    const name = `awood-backup-${toDay(now)}.json`
    const file = new File([text], name, { type: 'application/json' })

    // Home screen apps on iPhone cannot download reliably, so use the Share sheet.
    const isTouch = window.matchMedia('(pointer: coarse)').matches
    if (isTouch && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] })
        setMessage({ text: `Backup made with ${contents(saved)}. Check it is where you saved it.` })
      } catch (error) {
        const cancelled = error instanceof DOMException && error.name === 'AbortError'
        setMessage(
          cancelled ? null : { text: 'The backup could not be shared. Please try again.', error: true },
        )
      }
      return
    }

    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = name
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    setMessage({ text: `Backup made with ${contents(saved)}. Look in your Downloads folder.` })
  }

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setWaiting(null)
    setMessage(null)
    try {
      setWaiting(parseBackup(await file.text()))
    } catch (error) {
      setMessage({
        text: error instanceof BackupError ? error.message : 'This file could not be read.',
        error: true,
      })
    }
  }

  async function restore(backup: Backup) {
    try {
      await restoreAll(backup)
      setWaiting(null)
      setMessage({ text: `Restored ${contents(backup)}.` })
      await onRestored()
    } catch {
      setMessage({ text: 'The backup could not be restored. Nothing was changed.', error: true })
    }
  }

  return (
    <section className="panel" aria-labelledby="backup-title">
      <h2 id="backup-title">Backup and restore</h2>
      <p className="note">
        A backup is one file with your runs, races and everything you recorded in your plans. It is private
        health data, so keep it somewhere safe.
      </p>
      <div className="actions">
        <button className="button" onClick={save}>
          Save backup
        </button>
        <label className="button secondary">
          Restore
          <input type="file" accept=".json,application/json" onChange={choose} />
        </label>
      </div>

      {waiting && (
        <div className="panel warn" role="alert">
          <p>
            This backup is from {formatDate(new Date(waiting.createdAt))},{' '}
            {formatTime(new Date(waiting.createdAt))}. It has {contents(waiting)}.
          </p>
          <p>
            Restoring replaces the {contents(saved)} in the app now. This cannot be undone.
          </p>
          <div className="actions">
            <button className="button" onClick={() => restore(waiting)}>
              Replace my data
            </button>
            <button className="button secondary" onClick={() => setWaiting(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {message && (
        <p className={message.error ? 'status error' : 'status'} role={message.error ? 'alert' : 'status'}>
          {message.text}
        </p>
      )}
    </section>
  )
}
