/*
 * Keeps a copy of the app's own files so it opens offline.
 *
 * It only ever touches cached app files. Your runs and plan are in IndexedDB,
 * which this file never opens, so an update cannot erase them.
 *
 * The build fills in the two values below (see vite.config.ts).
 */
const VERSION = '__VERSION__'
const FILES = __FILES__

const PREFIX = 'running-app-files-'
const CACHE = PREFIX + VERSION

self.addEventListener('install', (event) => {
  // All or nothing: if one file fails, the old version simply keeps working.
  const requests = FILES.map((file) => new Request(file, { cache: 'reload' }))
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(requests)))
})

// A new version waits until you press Update, so it never interrupts an import.
self.addEventListener('message', (event) => {
  if (event.data === 'update') self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(
        names.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n)),
      ),
    ),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const page = request.mode === 'navigate' ? './' : request
      return (await cache.match(page, { ignoreSearch: true, ignoreVary: true })) ?? fetch(request)
    }),
  )
})
