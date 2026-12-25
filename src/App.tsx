import { useCallback, useEffect, useState } from 'react'
import { ImportPanel } from './ImportPanel.tsx'
import { latestRuns } from './lib/db.ts'
import type { Run } from './lib/types.ts'
import { RunList } from './RunList.tsx'

export function App() {
  const [runs, setRuns] = useState<Run[] | null>(null)
  const [failed, setFailed] = useState(false)

  const refresh = useCallback(() => {
    latestRuns(10).then(
      (latest) => {
        setRuns(latest)
        setFailed(false)
      },
      () => setFailed(true),
    )
  }, [])

  useEffect(refresh, [refresh])

  return (
    <main>
      <h1>My runs</h1>
      <ImportPanel onImported={refresh} />
      {failed ? (
        <p className="error" role="alert">
          Your saved runs could not be opened. Private browsing can block storage, so try a normal
          window.
        </p>
      ) : (
        runs && <RunList runs={runs} />
      )}
    </main>
  )
}
