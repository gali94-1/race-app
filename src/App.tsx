import { useCallback, useEffect, useState } from 'react'
import { BackupPanel } from './BackupPanel.tsx'
import { Dashboard } from './Dashboard.tsx'
import { ImportPanel } from './ImportPanel.tsx'
import { loadAll, type Saved } from './lib/db.ts'
import { PlanScreen } from './PlanScreen.tsx'
import { RunList } from './RunList.tsx'
import { UpdateBanner } from './UpdateBanner.tsx'

const SCREENS = [
  { hash: '#/', label: 'Dashboard' },
  { hash: '#/plan', label: 'Plan' },
  { hash: '#/runs', label: 'Runs' },
  { hash: '#/data', label: 'Data' },
]

const currentScreen = () =>
  SCREENS.find((s) => s.hash === window.location.hash)?.label ?? 'Dashboard'

export function App() {
  const [screen, setScreen] = useState(currentScreen)
  // `now` is read together with the saved data, so the numbers always match the date.
  const [data, setData] = useState<(Saved & { now: Date }) | null>(null)
  const [failed, setFailed] = useState(false)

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
      setScreen(currentScreen())
      window.scrollTo(0, 0)
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('hashchange', onHashChange)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('hashchange', onHashChange)
    }
  }, [refresh])

  // Tells the loading screen in index.html how the first load went.
  useEffect(() => {
    if (failed) window.splash?.fail()
    else if (data) void window.splash?.done()
  }, [data, failed])

  return (
    <>
      <main>
        <h1>My runs</h1>
        <UpdateBanner />
        {failed && (
          <p className="error" role="alert">
            Your saved data could not be opened. Private browsing can block storage, so try a normal
            window.
          </p>
        )}
        {/* Hidden rather than removed, so changing screen does not stop an import. */}
        <div hidden={screen !== 'Data'}>
          <ImportPanel onImported={refresh} />
          {data && <BackupPanel saved={data} onRestored={refresh} />}
        </div>
        {!failed && data && screen !== 'Data' && (
          screen === 'Plan' ? (
            <PlanScreen runs={data.runs} records={data.plan} now={data.now} onSaved={refresh} />
          ) : data.runs.length === 0 ? (
            <section className="empty">
              <h2>No runs yet</h2>
              <p>Import your Apple Health export to see your running here.</p>
              <a className="button" href="#/data">Go to import</a>
            </section>
          ) : screen === 'Runs' ? (
            <RunList runs={data.runs.slice(-10).reverse()} />
          ) : (
            <Dashboard runs={data.runs} now={data.now} />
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
