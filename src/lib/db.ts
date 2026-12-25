import { FIRST_RACE, upgradeOldPlan, type OldRecord } from './firstRace.ts'
import { cleanLinks } from './races.ts'
import type { Race, Run, Saved, SessionRecord } from './types.ts'

/*
 * All saved data lives here, in the browser's own database on this device.
 *
 * The name is the app's original one. Changing it would leave saved data behind.
 */
const NAME = 'running-app'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 3)
    // An upgrade is all or nothing: if any step fails, the database stays as it was.
    request.onupgradeneeded = (event) => {
      const db = request.result
      const tx = request.transaction!
      if (event.oldVersion < 1) {
        db.createObjectStore('runs', { keyPath: 'id' }).createIndex('start', 'start')
      }
      // The original single plan. Since version 3 it is only an untouched safety copy.
      if (event.oldVersion < 2) db.createObjectStore('plan', { keyPath: 'id' })
      if (event.oldVersion < 3) {
        const races = db.createObjectStore('races', { keyPath: 'id' })
        const records = db.createObjectStore('records', { keyPath: ['raceId', 'id'] })
        // Someone opening the app for the first time starts with no races.
        if (event.oldVersion > 0) {
          const old: IDBRequest<OldRecord[]> = tx.objectStore('plan').getAll()
          old.onsuccess = () => {
            const upgraded = upgradeOldPlan(old.result)
            for (const race of upgraded.races) races.put(race)
            for (const record of upgraded.records) records.put(record)
          }
        }
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

type Stores = Record<'runs' | 'plan' | 'races' | 'records', IDBObjectStore>

/**
 * Does some work in one transaction: either all of it is saved or none of it.
 * `work` returns a function that gives the result once everything is finished.
 */
async function transact<T>(mode: IDBTransactionMode, work: (stores: Stores) => () => T): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(['runs', 'plan', 'races', 'records'], mode)
      const result = work({
        runs: tx.objectStore('runs'),
        plan: tx.objectStore('plan'),
        races: tx.objectStore('races'),
        records: tx.objectStore('records'),
      })
      tx.oncomplete = () => resolve(result())
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

/** Saves imported runs. Returns how many were new. */
export function saveRuns(imported: Run[]): Promise<number> {
  return transact('readwrite', ({ runs }) => {
    const before = runs.count()
    for (const run of imported) runs.put(run)
    const after = runs.count()
    return () => after.result - before.result
  })
}

export function loadAll(): Promise<Saved> {
  return transact('readonly', (stores) => {
    const runs: IDBRequest<Run[]> = stores.runs.index('start').getAll()
    const races: IDBRequest<Race[]> = stores.races.getAll()
    const records: IDBRequest<SessionRecord[]> = stores.records.getAll()
    return () => ({ runs: runs.result, races: races.result, records: records.result })
  })
}

/** Saves session records, together with any runs and races that change with them. */
export function saveRecords(
  changed: SessionRecord[],
  typed: Run[] = [],
  replacedRunIds: string[] = [],
  changedRaces: Race[] = [],
): Promise<void> {
  return transact('readwrite', ({ records, runs, races }) => {
    for (const race of changedRaces) races.put(race)
    for (const record of changed) records.put(record)
    for (const id of replacedRunIds) runs.delete(id)
    for (const run of typed) runs.put(run)
    return () => undefined
  })
}

/** Saves races, along with any session records that change with them. */
export function saveRaces(changed: Race[], changedRecords: SessionRecord[] = []): Promise<void> {
  return transact('readwrite', ({ races, records }) => {
    for (const race of changed) races.put(race)
    for (const record of changedRecords) records.put(record)
    return () => undefined
  })
}

/** Every record whose key starts with this race's id. */
const recordsOf = (raceId: string) => IDBKeyRange.bound([raceId], [raceId, []])

/** Saves a new plan. `kept` is every record this race still has. */
export function savePlan(changed: Race[], raceId: string, kept: SessionRecord[]): Promise<void> {
  return transact('readwrite', ({ races, records }) => {
    for (const race of changed) races.put(race)
    records.delete(recordsOf(raceId))
    for (const record of kept) records.put(record)
    return () => undefined
  })
}

/** Deletes one race with its plan and records. Imported runs are never touched. */
export function deleteRace(id: string): Promise<void> {
  return transact('readwrite', ({ races, records, plan }) => {
    races.delete(id)
    records.delete(recordsOf(id))
    if (id === FIRST_RACE.id) plan.clear()
    const left: IDBRequest<Race[]> = races.getAll()
    left.onsuccess = () => {
      for (const race of cleanLinks(left.result)) races.put(race)
    }
    return () => undefined
  })
}

/** Replaces everything in the app with the contents of a backup. */
export function restoreAll(saved: Saved): Promise<void> {
  return transact('readwrite', ({ runs, plan, races, records }) => {
    for (const store of [runs, plan, races, records]) store.clear()
    for (const run of saved.runs) runs.put(run)
    for (const race of saved.races) races.put(race)
    for (const record of saved.records) records.put(record)
    return () => undefined
  })
}
