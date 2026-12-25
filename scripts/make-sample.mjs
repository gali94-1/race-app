/*
 * Makes a small, completely made-up Apple Health export for testing.
 * Run it with: npm.cmd run sample
 */
import { writeFileSync } from 'node:fs'
import { crc32, deflateRawSync } from 'node:zlib'

const pad = (n) => String(n).padStart(2, '0')
const stamp = (ms) => {
  const d = new Date(ms)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ` +
    `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} +0000`
}

function workout({ type = 'Running', date, min, km, bpm, oldStyle }) {
  const start = Date.parse(`${date}Z`)
  const end = stamp(start + min * 60_000)
  const old = oldStyle ? ` totalDistance="${km}" totalDistanceUnit="mi"` : ''
  const stat = (name, values) =>
    `  <WorkoutStatistics type="HKQuantityTypeIdentifier${name}" startDate="${stamp(start)}" endDate="${end}" ${values}/>\n`
  return ` <Workout workoutActivityType="HKWorkoutActivityType${type}" duration="${min}" durationUnit="min"${old} sourceName="Sample &amp; Watch" startDate="${stamp(start)}" endDate="${end}">
  <MetadataEntry key="HKIndoorWorkout" value="0"/>
  <WorkoutEvent type="HKWorkoutEventTypeSegment" date="${stamp(start)}" duration="5" durationUnit="min"/>
${km && !oldStyle ? stat('DistanceWalkingRunning', `sum="${km}" unit="km"`) : ''}${bpm ? stat('HeartRate', `average="${bpm}" minimum="92" maximum="181" unit="count/min"`) : ''} </Workout>
`
}

// 12 runs, so the two oldest should NOT appear in the "last 10" list.
const workouts = [
  { date: '2026-11-01T08:00:00', min: 24.5, km: 2.5, oldStyle: true }, // miles, no heart rate
  { date: '2026-11-05T07:15:00', min: 31.2, km: 5.05, bpm: 148.2 },
  { date: '2026-11-08T09:30:00', min: 62.75, km: 10.12, bpm: 152.6 },
  { date: '2026-11-12T07:10:00', min: 28.4, km: 3.1, oldStyle: true }, // miles, no heart rate
  { date: '2026-11-15T09:05:00', min: 75.1, km: 12.3, bpm: 150.4 },
  { type: 'Walking', date: '2026-11-17T12:00:00', min: 40, km: 3.4, bpm: 98 },
  { date: '2026-11-19T18:20:00', min: 30, bpm: 144.9 }, // no distance
  { date: '2026-11-22T09:00:00', min: 118.6, km: 18.75, bpm: 154.1 },
  { type: 'Cycling', date: '2026-11-25T17:00:00', min: 55, bpm: 131 },
  { date: '2026-11-28T08:45:00', min: 26.35, km: 5, bpm: 168.3 },
  { date: '2026-12-02T07:05:00', min: 36.9, km: 6.2, bpm: 146.7 },
  { date: '2026-12-06T09:15:00', min: 124.25, km: 21.1, bpm: 157.8 },
  { date: '2026-12-10T07:20:00', min: 29.8, km: 4.6, bpm: 139.5 },
  { date: '2026-12-13T09:10:00', min: 58.05, km: 9.84, bpm: 151 },
]

const step = (i) =>
  ` <Record type="HKQuantityTypeIdentifierStepCount" sourceName="Sample Phone" unit="count" startDate="${stamp(1793491200000 + i * 600_000)}" endDate="${stamp(1793491500000 + i * 600_000)}" value="${100 + (i % 90)}"/>\n`

export const xmlStart = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE HealthData [
<!ELEMENT HealthData (ExportDate,Me,(Record|Workout)*)>
<!ELEMENT Workout ((MetadataEntry|WorkoutEvent|WorkoutStatistics)*)>
]>
<HealthData locale="en_GB">
 <ExportDate value="2026-12-14 10:00:00 +0000"/>
`
export const steps = (count) => Array.from({ length: count }, (_, i) => step(i)).join('')
export const xmlEnd = workouts.map(workout).join('') + '</HealthData>\n'

/** Packs { name: contents } into a zip. */
export function makeZip(files) {
  const parts = []
  const directory = []
  let offset = 0
  for (const [name, contents] of Object.entries(files)) {
    const data = Buffer.from(contents)
    const packed = deflateRawSync(data)
    const nameBytes = Buffer.from(name)

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(8, 8)
    local.writeUInt16LE(0x21, 12)
    local.writeUInt32LE(crc32(data), 14)
    local.writeUInt32LE(packed.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBytes.length, 26)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    local.copy(central, 6, 4, 30)
    central.writeUInt32LE(offset, 42)

    parts.push(local, nameBytes, packed)
    directory.push(central, nameBytes)
    offset += 30 + nameBytes.length + packed.length
  }
  const dir = Buffer.concat(directory)
  const end = Buffer.alloc(22)
  const count = Object.keys(files).length
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(count, 8)
  end.writeUInt16LE(count, 10)
  end.writeUInt32LE(dir.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...parts, dir, end])
}

if (import.meta.main) {
  const target = new URL('../sample-data/sample-export.zip', import.meta.url)
  writeFileSync(target, makeZip({
    'apple_health_export/export_cda.xml': '<ClinicalDocument/>',
    'apple_health_export/export.xml': xmlStart + steps(500) + xmlEnd,
  }))
  console.log('Made sample-data/sample-export.zip')
}
