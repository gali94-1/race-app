import type { Run } from './types.ts'

/*
 * Reads Apple Health XML piece by piece and picks out running workouts.
 * A normal XML parser would need the whole file in memory, so this one skips
 * straight from one <Workout ...> to the next and forgets everything between.
 */

const OPEN = '<Workout'
const CLOSE = '</Workout>'
const TAIL = 16 // enough to recognise a tag that is cut in half between pieces
const RUNNING = 'HKWorkoutActivityTypeRunning'
const DISTANCE = 'HKQuantityTypeIdentifierDistanceWalkingRunning'
const HEART_RATE = 'HKQuantityTypeIdentifierHeartRate'

const KM_PER_UNIT: Record<string, number> = {
  km: 1, m: 0.001, mi: 1.609344, yd: 0.0009144, ft: 0.0003048,
}
const SECONDS_PER_UNIT: Record<string, number> = { s: 1, sec: 1, min: 60, hr: 3600, h: 3600 }

type Attributes = Record<string, string | undefined>

export class RunScanner {
  /** True once the text has been recognised as an Apple Health export. */
  isHealthData = false
  private runs = new Map<string, Run>()
  private buffer = ''
  private closeSearchFrom = 0

  get count() {
    return this.runs.size
  }

  push(text: string) {
    this.buffer += text
    const buf = this.buffer
    if (!this.isHealthData && buf.includes('<HealthData')) this.isHealthData = true

    let pos = 0
    while (true) {
      const start = buf.indexOf(OPEN, pos)
      if (start === -1) break
      const next = buf[start + OPEN.length]
      if (next === undefined) return this.keepFrom(start)
      // Skip <WorkoutEvent>, <WorkoutStatistics>, <WorkoutRoute>...
      if (!/\s/.test(next)) {
        pos = start + OPEN.length
        continue
      }

      const tagEnd = findTagEnd(buf, start)
      if (tagEnd === -1) return this.keepFrom(start)
      pos = tagEnd + 1
      const attrs = parseAttributes(buf.slice(start, tagEnd))
      if (attrs.workoutActivityType !== RUNNING) continue

      let inner = ''
      if (buf[tagEnd - 1] !== '/') {
        const close = buf.indexOf(CLOSE, Math.max(pos, start + this.closeSearchFrom))
        if (close === -1) {
          this.keepFrom(start)
          this.closeSearchFrom = Math.max(0, this.buffer.length - CLOSE.length)
          return
        }
        inner = buf.slice(pos, close)
        pos = close + CLOSE.length
      }
      this.closeSearchFrom = 0
      this.add(toRun(attrs, inner))
    }
    this.keepFrom(Math.max(pos, buf.length - TAIL))
  }

  /** Call after the last piece. Returns the runs, or null if the file was cut short. */
  finish(): Run[] | null {
    return this.buffer.startsWith(OPEN) ? null : [...this.runs.values()]
  }

  private keepFrom(index: number) {
    this.buffer = this.buffer.slice(index)
  }

  private add(run: Run | null) {
    if (!run) return
    const same = this.runs.get(run.id)
    this.runs.set(run.id, {
      ...run,
      distanceKm: run.distanceKm ?? same?.distanceKm ?? null,
      avgHeartRate: run.avgHeartRate ?? same?.avgHeartRate ?? null,
    })
  }
}

/** Finds the ">" that ends a tag, ignoring any inside quoted values. */
function findTagEnd(text: string, from: number): number {
  let quote = ''
  for (let i = from; i < text.length; i++) {
    const c = text[i]
    if (quote) {
      if (c === quote) quote = ''
    } else if (c === '"' || c === "'") quote = c
    else if (c === '>') return i
  }
  return -1
}

function parseAttributes(tag: string): Attributes {
  const result: Attributes = {}
  for (const m of tag.matchAll(/([\w:]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    result[m[1]] = m[2] ?? m[3]
  }
  return result
}

/** "2026-12-01 07:30:00 +0000" -> milliseconds. Safari needs the strict ISO form. */
function parseDate(value = ''): number {
  const m = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) ([+-]\d\d):?(\d\d)$/.exec(value)
  return m ? Date.parse(`${m[1]}T${m[2]}${m[3]}:${m[4]}`) : NaN
}

/** Converts a value using a unit table. Missing, zero or unknown becomes null. */
function convert(value: string | undefined, unit = '', table: Record<string, number>) {
  const result = Number(value) * table[unit]
  return result > 0 && Number.isFinite(result) ? result : null
}

function toRun(attrs: Attributes, inner: string): Run | null {
  const start = parseDate(attrs.startDate)
  const end = parseDate(attrs.endDate)
  if (Number.isNaN(start) || Number.isNaN(end)) return null

  // Exports from before iOS 16 put distance on the workout itself.
  let distanceKm = convert(attrs.totalDistance, attrs.totalDistanceUnit, KM_PER_UNIT)
  let avgHeartRate: number | null = null

  // Newer ones use <WorkoutStatistics>. Those inside a <WorkoutActivity> cover
  // only part of the workout, so they are ignored.
  let depth = 0
  const tags = /<(\/?)(WorkoutActivity|WorkoutStatistics)\b((?:"[^"]*"|'[^']*'|[^"'>])*)>/g
  for (const [, slash, name, rest] of inner.matchAll(tags)) {
    if (name === 'WorkoutActivity') {
      if (slash) depth--
      else if (!rest.endsWith('/')) depth++
    } else if (!slash && depth === 0) {
      const stat = parseAttributes(rest)
      if (stat.type === DISTANCE) distanceKm = convert(stat.sum, stat.unit, KM_PER_UNIT) ?? distanceKm
      if (stat.type === HEART_RATE) {
        avgHeartRate = convert(stat.average, stat.unit, { 'count/min': 1, 'count/s': 60 })
      }
    }
  }

  return {
    id: `${start}-${end}`,
    start,
    durationSec:
      convert(attrs.duration, attrs.durationUnit ?? 'min', SECONDS_PER_UNIT) ?? (end - start) / 1000,
    distanceKm,
    avgHeartRate,
  }
}
