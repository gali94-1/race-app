import type { Run } from './types.ts'

/* All saved data lives here, in the browser's own database on this device. */

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('running-app', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('runs', { keyPath: 'id' }).createIndex('start', 'start')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

/** Saves all runs together (all or nothing). Returns how many were new. */
export async function saveRuns(runs: Run[]): Promise<number> {
  const db = await open()
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('runs', 'readwrite')
      const store = tx.objectStore('runs')
      let before = 0
      let after = 0
      store.count().onsuccess = (e) => (before = (e.target as IDBRequest<number>).result)
      for (const run of runs) store.put(run)
      store.count().onsuccess = (e) => (after = (e.target as IDBRequest<number>).result)
      tx.oncomplete = () => resolve(after - before)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

export async function latestRuns(limit: number): Promise<Run[]> {
  const db = await open()
  try {
    return await new Promise((resolve, reject) => {
      const runs: Run[] = []
      const request = db.transaction('runs').objectStore('runs').index('start').openCursor(null, 'prev')
      request.onsuccess = () => {
        const cursor = request.result
        if (!cursor || runs.length >= limit) return resolve(runs)
        runs.push(cursor.value)
        cursor.continue()
      }
      request.onerror = () => reject(request.error)
    })
  } finally {
    db.close()
  }
}
