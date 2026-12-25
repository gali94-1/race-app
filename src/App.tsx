import { useCallback, useEffect, useState } from 'react'
import { BackupPanel } from './BackupPanel.tsx'
import { Dashboard } from './Dashboard.tsx'
import { ImportMatches } from './ImportMatches.tsx'
import { ImportPanel } from './ImportPanel.tsx'
import { loadAll } from './lib/db.ts'
import { buildSessions } from './lib/plan.ts'
import { outcomeOf } from './lib/progress.ts'
import { countedRuns } from './lib/typedRuns.ts'
import type { Saved } from './lib/types.ts'
import { PlanTab } from './PlanTab.tsx'
import { RunList } from './RunList.tsx'
import { UpdateBanner } from './UpdateBanner.tsx'

const SCREENS = [
  { hash: '#/', label: 'Dashboard' },
  { hash: '#/plan', label: 'Plan' },
  { hash: '#/runs', label: 'Runs' },
  { hash: '#/data', label: 'Data' },
]

/** Plan has screens of its own, such as #/plan/new, which all belong to its tab. */
const screenFor = (hash: string) =>
  SCREENS.find((s) => s.hash === hash)?.label ?? (hash.startsWith('#/plan/') ? 'Plan' : 'Dashboard')

export function App() {
  const [hash, setHash] = useState(window.location.hash)
  const screen = screenFor(hash)
  // `now` is read together with the saved data, so the numbers always match the date.
  const [data, setData] = useState<(Saved & { now: Date }) | null>(null)
  const [failed, setFailed] = useState(false)
  const [imports, setImports] = useState(0)

  const refresh = useCallback(() => {
    return loadAll().then(
      (saved) => {
        setData({ ...saved, now: new Date() })
        setFailed(false)
      },
      () => setFailed(true),
    )
  }, [])

  useEffect(() => {
    void refresh()
    // Coming back to the app later, perhaps on another day, updates everything.
    const onVisible = () => document.visibilityState === 'visible' && void refresh()
    const onHashChange = () => {
      setHash(window.location.hash)
      window.scrollTo(0, 0)
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('hashchange', onHashChange)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('hashchange', onHashChange)
    }
  }, [refresh])

  // Tells the loading screen in index.html which race to count down to, and how
  // the first load went.
  useEffect(() => {
    if (failed) window.splash?.fail()
    else if (data) {
      const active = data.races.find(
        (race) => race.active && !outcomeOf(buildSessions(race, data.records)),
      )
      window.splash?.setRace(active ? { name: active.name, date: active.date } : null)
      void window.splash?.done()
    }
  }, [data, failed])

  const runs = data ? countedRuns(data.runs, data.records) : []

  return (
    <>
      <main>
        <h1>Awood</h1>
        <UpdateBanner />
        {failed && (
          <p className="error" role="alert">
            Your saved data could not be opened. Private browsing can block storage, so try a normal
            window.
          </p>
        )}
        {/* Hidden rather than removed, so changing screen does not stop an import. */}
        <div hidden={screen !== 'Data'}>
          <ImportPanel onImported={() => void refresh().then(() => setImports((n) => n + 1))} />
          {data && imports > 0 && <ImportMatches key={imports} saved={data} onSaved={refresh} />}
          {data && <BackupPanel saved={data} onRestored={refresh} />}
        </div>
        {!failed && data && screen !== 'Data' && (
          screen === 'Plan' ? (
            <PlanTab saved={data} counted={runs} now={data.now} hash={hash} onSaved={refresh} />
          ) : runs.length === 0 ? (
            <section className="empty">
              <h2>No runs yet</h2>
              <p>Import your Apple Health export, or record a session in your plan, to see your running here.</p>
              <a className="button" href="#/data">Go to import</a>
            </section>
          ) : screen === 'Runs' ? (
            <RunList runs={runs.slice(-10).reverse()} />
          ) : (
            <Dashboard runs={runs} now={data.now} />
          )
        )}
      </main>
      <nav aria-label="Screens">
        {SCREENS.map(({ hash, label }) => (
          <a key={hash} href={hash} aria-current={screen === label ? 'page' : undefined}>
            {label}
          </a>
        ))}
      </nav>
    </>
  )
}
