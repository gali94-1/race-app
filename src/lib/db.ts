import type { Run, SessionRecord } from './types.ts'

/* All saved data lives here, in the browser's own database on this device. */

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('running-app', 2)
    request.onupgradeneeded = (event) => {
      const db = request.result
      // Each step adds to what is there, so existing data is kept.
      if (event.oldVersion < 1) {
        db.createObjectStore('runs', { keyPath: 'id' }).createIndex('start', 'start')
      }
      if (event.oldVersion < 2) db.createObjectStore('plan', { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

/**
 * Does some work in one transaction: either all of it is saved or none of it.
 * `work` returns a function that gives the result once everything is finished.
 */
async function transact<T>(
  mode: IDBTransactionMode,
  work: (runs: IDBObjectStore, plan: IDBObjectStore) => () => T,
): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(['runs', 'plan'], mode)
      const result = work(tx.objectStore('runs'), tx.objectStore('plan'))
      tx.oncomplete = () => resolve(result())
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

/** Saves imported runs. Returns how many were new. */
export function saveRuns(imported: Run[]): Promise<number> {
  return transact('readwrite', (runs) => {
    const before = runs.count()
    for (const run of imported) runs.put(run)
    const after = runs.count()
    return () => after.result - before.result
  })
}

export interface Saved {
  /** Oldest first. */
  runs: Run[]
  plan: SessionRecord[]
}

export function loadAll(): Promise<Saved> {
  return transact('readonly', (runs, plan) => {
    const allRuns: IDBRequest<Run[]> = runs.index('start').getAll()
    const allPlan: IDBRequest<SessionRecord[]> = plan.getAll()
    return () => ({ runs: allRuns.result, plan: allPlan.result })
  })
}

export function savePlan(records: SessionRecord[]): Promise<void> {
  return transact('readwrite', (_, plan) => {
    for (const record of records) plan.put(record)
    return () => undefined
  })
}

/** Replaces everything in the app with the contents of a backup. */
export function restoreAll(saved: Saved): Promise<void> {
  return transact('readwrite', (runs, plan) => {
    runs.clear()
    plan.clear()
    for (const run of saved.runs) runs.put(run)
    for (const record of saved.plan) plan.put(record)
    return () => undefined
  })
}
