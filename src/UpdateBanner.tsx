import { useEffect, useState } from 'react'

/** Turns on offline use, and offers a button when a new version is ready. */
export function UpdateBanner() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null)

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
    const { serviceWorker } = navigator
    let registration: ServiceWorkerRegistration | undefined

    const check = () => {
      // With no controller this is the first visit, so there is nothing to update.
      if (registration?.waiting && serviceWorker.controller) setWaiting(registration.waiting)
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') registration?.update().catch(() => {})
    }
    // Once the new version takes over, load it.
    const hadController = serviceWorker.controller !== null
    const onChange = () => hadController && window.location.reload()

    serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).then(
      (r) => {
        registration = r
        check()
        // An update may already be downloading, or may start later.
        const watch = () => r.installing?.addEventListener('statechange', check)
        watch()
        r.addEventListener('updatefound', watch)
      },
      (error) => console.error('Offline use is not available', error),
    )
    document.addEventListener('visibilitychange', onVisible)
    serviceWorker.addEventListener('controllerchange', onChange)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      serviceWorker.removeEventListener('controllerchange', onChange)
    }
  }, [])

  if (!waiting) return null
  return (
    <section className="panel update" role="status">
      <p>A new version is ready. Your runs and plans will be kept.</p>
      <div className="actions">
        <button className="button" onClick={() => waiting.postMessage('update')}>
          Update
        </button>
      </div>
    </section>
  )
}
