import { HALF_KM, predictTime, type Fitness } from './fitness.ts'
import { formatPace } from './format.ts'
import { addDays, daysBetween, fromDay } from './plan.ts'
import { describeDistance } from './races.ts'
import type { Plan, PlannedSession, PlanWeek, Race } from './types.ts'

/*
 * Makes a training plan from fixed rules. No AI and no randomness: the same
 * answers always give the same plan. General guidance, not medical advice.
 *
 * Growth limits compare a week with the last normal week, not with a lighter
 * week, because a lighter week is meant to be followed by a return to normal.
 */

type Standard = '5k' | '10k' | 'half' | 'marathon'

const RULES: Record<Standard, { longest: number; enough: number; taperWeeks: number; maxFast: number }> = {
  // longest: the longest training run. enough: the least that makes the date realistic.
  '5k': { longest: 8, enough: 5, taperWeeks: 1, maxFast: 2 },
  '10k': { longest: 12, enough: 8, taperWeeks: 1, maxFast: 3 },
  half: { longest: 18, enough: 14, taperWeeks: 2, maxFast: 5 },
  marathon: { longest: 32, enough: 26, taperWeeks: 3, maxFast: 5 },
}

/** How much of the peak to run in each week before the race, race week first. */
const TAPER = [0.35, 0.6, 0.75, 0.85]
const LIGHT = 0.75
/** The most of a week's distance that may be in its long run, by number of runs. */
const LONG_SHARE = [1, 1, 0.65, 0.55, 0.5, 0.45, 0.45]
export const MAX_PLAN_KM = 42.195

export interface Answers {
  start: string
  /** Days that are free to run. 0 is Monday, 6 is Sunday. */
  days: number[]
  longDay: number
  fitness: Fitness
  felt: 'easy' | 'ok' | 'hard'
  injury: boolean
}

export interface Assessment {
  plan: Plan
  /** Longest training run the plan safely reaches. */
  longestKm: number
  problems: string[]
  tooSoon: boolean
  /** Ways to fix the problems. null when one does not help. */
  laterDate: string | null
  easierTarget: number | null
  notes: string[]
}

export function standardFor(km: number): Standard {
  if (km <= 7.5) return '5k'
  if (km <= 15) return '10k'
  return km <= 30 ? 'half' : 'marathon'
}

export const weekdayOf = (day: string) => (fromDay(day).getDay() + 6) % 7
export const mondayOf = (day: string) => addDays(day, -weekdayOf(day))
const half = (km: number) => Math.floor(km * 2 + 1e-9) / 2
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

/** Easy pace is 65 to 100 seconds per km slower than half marathon pace. */
export const easyPaceFor = (halfPace: number) =>
  `${formatPace(halfPace + 65)}–${formatPace(halfPace + 100)}`

/**
 * Chooses which free days to run on: always the long run day, spread out as
 * evenly as possible, and never more than two in a row, even across weeks.
 */
export function chooseDays(free: number[], longDay: number, count: number): number[] {
  let best: { days: number[]; score: number } | null = null
  for (let mask = 0; mask < 128; mask++) {
    const days = [0, 1, 2, 3, 4, 5, 6].filter((d) => mask & (1 << d))
    if (days.length !== count || !days.includes(longDay) || !days.every((d) => free.includes(d))) continue
    if (days.some((d) => days.includes((d + 1) % 7) && days.includes((d + 2) % 7))) continue
    const gaps = days.map((d, i) => (days[(i + 1) % count] - d + 7) % 7 || 7)
    const tiredDay = days.includes((longDay + 1) % 7) ? 0.5 : 0
    const score = sum(gaps.map((g) => 1 / g ** 2)) + tiredDay
    if (!best || score < best.score - 1e-9) best = { days, score }
  }
  return best?.days ?? (count > 1 ? chooseDays(free, longDay, count - 1) : [longDay])
}

/** Splits a week into its long run and other runs, using fewer days when distance is low. */
function splitWeek(total: number, longLimit: number, maxRuns: number, runsPossible: (n: number) => number) {
  let runs = runsPossible(maxRuns)
  for (; runs > 2; runs--) {
    const long = Math.min(longLimit, total * LONG_SHARE[runs])
    if ((total - long) / (runs - 1) >= 3) break
  }
  const long = Math.max(1, half(Math.min(longLimit, total * LONG_SHARE[runs])))
  // Other runs stay clearly shorter than the long run.
  const other = Math.max(1, half(Math.min((total - long) / (runs - 1), Math.max(long * 0.8, 1))))
  return { runs, long, other }
}

/** Builds the sessions. `trainingRaces` are earlier races to use as training runs. */
export function makePlan(race: Race, answers: Answers, trainingRaces: Race[] = []) {
  const { start, days: free, longDay, fitness, felt, injury } = answers
  const standard = standardFor(race.distanceKm)
  const rule = RULES[standard]
  const base = fitness.weeklyKm ?? 0
  const recentLong = fitness.longestKm ?? 0
  const targetPace = race.targetSec === null ? null : race.targetSec / race.distanceKm
  const fastPace = fitness.halfPace === null ? null : (targetPace ?? fitness.halfPace)

  const firstMonday = mondayOf(start)
  const raceMonday = mondayOf(race.date)
  const lastWeek = daysBetween(firstMonday, raceMonday) / 7
  // A race early in the week needs its rest in the week before.
  const taperWeeks = rule.taperWeeks + (weekdayOf(race.date) <= 2 ? 1 : 0)
  const buildWeeks = lastWeek + 1 - taperWeeks
  const partial = start > firstMonday

  const possible = (n: number) => chooseDays(free, longDay, n).length
  const maxRuns = possible(Math.min(6, Math.max(2, Math.ceil(fitness.runsPerWeek ?? 1) + 1)))
  const weeklyPeak = Math.max(base, rule.longest / LONG_SHARE[maxRuns])

  let highTotal = base
  let highLong = felt === 'hard' ? recentLong * 0.8 : recentLong
  let normalWeeks = 0
  let atPeak = false
  const notes: string[] = []
  const weeks: PlanWeek[] = []

  for (let w = 0; w <= lastWeek; w++) {
    const monday = addDays(firstMonday, w * 7)
    const toRace = lastWeek - w
    const isTaper = w >= buildWeeks
    const isPartial = w === 0 && partial
    const number = w + (partial ? 0 : 1)
    const isLight = !isTaper && !isPartial && number % 4 === 0 && w !== buildWeeks - 1

    let total: number
    let longLimit: number
    if (isTaper) {
      total = highTotal * TAPER[toRace]
      longLimit = highLong * TAPER[toRace]
    } else if (isLight) {
      total = highTotal * LIGHT
      longLimit = highLong * LIGHT
    } else if (isPartial) {
      total = Math.max(base, 2)
      longLimit = Math.max(highLong, 1)
    } else {
      total = Math.min(weeklyPeak, highTotal + Math.max(highTotal * 0.1, 3))
      const grow = normalWeeks > 0 || felt === 'easy' || recentLong === 0 ? 2 : 0
      longLimit = Math.min(rule.longest, highLong + grow)
      // Never two of the very longest runs in a row, apart from the last before the taper.
      if (atPeak && w !== buildWeeks - 1) longLimit = rule.longest * 0.8
    }

    const { runs, long, other } = splitWeek(total, Math.max(longLimit, 1), maxRuns, possible)
    const chosen = chooseDays(free, longDay, runs)
    const date = (d: number) => addDays(monday, d)

    // The faster run goes on the day furthest from the long run.
    const apart = (d: number) => Math.min((d - longDay + 7) % 7, (longDay - d + 7) % 7)
    const others = chosen.filter((d) => d !== longDay).sort((a, b) => apart(b) - apart(a))
    const settled = normalWeeks >= (felt === 'hard' ? 3 : 1)
    const isFast = !injury && fastPace !== null && settled && !isLight && (toRace === 0 || other >= 4)
    let sessions: PlannedSession[] = []
    const add = (d: number, km: number, kind: 'easy' | 'pace', optional: boolean) => {
      const fast = Math.min(rule.maxFast, Math.max(1, Math.floor(km / 3)))
      const text = kind === 'pace' ? `${km} km, middle ${fast} km at ${formatPace(fastPace!)}` : `${km} km easy`
      sessions.push({ id: date(d), text, km, kind, optional })
    }

    if (toRace === 0) {
      // Race week: at most two short runs, and a rest day before the race.
      const before = chosen.filter((d) => date(d) < addDays(race.date, -1)).slice(0, 2)
      const km = Math.min(5, Math.max(1, half(total / 2)))
      before.forEach((d, i) => add(d, km, i === 0 && isFast && km >= 3 ? 'pace' : 'easy', false))
      sessions.push({
        id: race.date,
        text: `Race, ${describeDistance(race).replace(/k$/, ' km').toLowerCase()}`,
        km: race.distanceKm,
        kind: 'race',
        optional: false,
      })
    } else {
      add(longDay, long, 'easy', false)
      others.forEach((d, i) =>
        add(d, other, i === 0 && isFast ? 'pace' : 'easy', runs >= 3 && i === others.length - 1),
      )
      // An earlier race replaces the long run and the faster run.
      const training = trainingRaces.find((r) => mondayOf(r.date) === monday && r.date >= start)
      if (training) {
        const longRun = date(longDay)
        sessions = sessions
          .filter((s) => s.id !== longRun && Math.abs(daysBetween(s.id, training.date)) > 1)
          .map((s) => ({ ...s, text: `${s.km} km easy`, kind: 'easy' as const }))
        sessions.push({
          id: training.date,
          text: `${training.name} as a training run`,
          km: training.distanceKm,
          kind: 'pace',
          optional: false,
        })
        if (training.distanceKm > highLong + 2) {
          notes.push(
            `${training.name} is longer than the ${half(highLong + 2)} km long run this plan would safely reach by then. Run it gently, or choose not to use it as training.`,
          )
        }
      }
    }

    if (!isTaper && !isLight && !isPartial) {
      highTotal = atPeak ? Math.max(highTotal, long + other * (runs - 1)) : long + other * (runs - 1)
      highLong = atPeak ? Math.max(highLong, long) : long
      atPeak = long >= rule.longest
      normalWeeks++
    }
    weeks.push({
      name: toRace === 0 ? 'Race week' : number === 0 ? 'First days' : `Week ${number}`,
      monday,
      sessions: sessions.filter((s) => s.id >= start).sort((a, b) => a.id.localeCompare(b.id)),
    })
  }

  const plan: Plan = {
    start,
    easyPace: fitness.halfPace === null ? '' : easyPaceFor(fitness.halfPace),
    racePace: targetPace === null ? '' : formatPace(targetPace),
    weeks: limitDaysInARow(weeks).filter((w) => w.sessions.length > 0),
    days: free,
    longDay,
  }
  const longest = Math.max(
    0,
    ...plan.weeks.flatMap((w) => w.sessions).filter((s) => s.kind === 'easy').map((s) => s.km),
  )
  return { plan, longestKm: longest, buildWeeks: Math.max(0, buildWeeks - (partial ? 1 : 0)), notes }
}

/** Different weeks can use different days, so this checks across week boundaries. */
export function limitDaysInARow(weeks: PlanWeek[], alsoRunning: string[] = []): PlanWeek[] {
  let result = weeks
  for (;;) {
    const sessions = result.flatMap((w) => w.sessions)
    const days = new Set([...sessions.map((s) => s.id.slice(0, 10)), ...alsoRunning])
    const middle = [...days].sort().find((d) => days.has(addDays(d, 1)) && days.has(addDays(d, 2)))
    if (!middle) return result
    const three = [middle, addDays(middle, 1), addDays(middle, 2)]
    // Drop the shortest run of the three, and never a race.
    const drop = sessions
      .filter((s) => three.includes(s.id.slice(0, 10)) && s.kind !== 'race')
      .sort((a, b) => a.km - b.km)[0]
    if (!drop) return result
    result = result.map((w) => ({ ...w, sessions: w.sessions.filter((s) => s !== drop) }))
  }
}

/** Seconds, rounded up to a friendly time: whole minutes, or 10 seconds for short races. */
const roundTarget = (seconds: number, km: number) => {
  const step = km <= 10 ? 10 : 60
  return Math.ceil(seconds / step) * step
}

/** How much faster than today a target may be: 0.5% per week of building, up to 8%. */
const MAX_GAIN = 0.08
const allowedGain = (buildWeeks: number) => Math.min(MAX_GAIN, buildWeeks * 0.005)

/** Makes the plan and explains anything unrealistic about it. */
export function assess(race: Race, answers: Answers, trainingRaces: Race[] = []): Assessment {
  const { halfPace } = answers.fitness
  const enough = Math.min(RULES[standardFor(race.distanceKm)].enough, race.distanceKm)
  const now = halfPace === null ? null : predictTime(halfPace * HALF_KM, HALF_KM, race.distanceKm)

  const check = (candidate: Race) => {
    const made = makePlan(candidate, answers, trainingRaces)
    const best = now === null ? null : now * (1 - allowedGain(made.buildWeeks))
    return {
      made,
      best,
      dateOk: made.longestKm >= enough,
      targetOk: candidate.targetSec === null || best === null || candidate.targetSec >= best - 0.5,
    }
  }

  const { made, best, dateOk, targetOk } = check(race)
  const problems: string[] = []
  if (!dateOk) {
    problems.push(
      `There is not enough time to build up safely. Your longest training run would be ${made.longestKm} km, and at least ${enough} km is sensible for this race.`,
    )
  }
  if (!targetOk) {
    problems.push(
      `Your runs suggest you could finish in about ${clock(roundTarget(now!, race.distanceKm))} today. Your target of ${clock(race.targetSec!)} is a bigger improvement than this plan can safely expect.`,
    )
  }

  // If no amount of time would make the target safe, look only for a safe date.
  const outOfReach = now !== null && race.targetSec !== null && race.targetSec < now * (1 - MAX_GAIN)
  let laterDate: string | null = null
  for (let week = 1; week <= 78 && !laterDate && (!dateOk || (!targetOk && !outOfReach)); week++) {
    const later = { ...race, date: addDays(race.date, week * 7) }
    const result = check(later)
    if (result.dateOk && (result.targetOk || outOfReach)) laterDate = later.date
  }

  const notes = [...made.notes]
  if (halfPace === null) {
    notes.push(
      race.targetSec === null
        ? 'Without a recent pace, the plan has no faster sessions. Run easy enough to talk.'
        : 'Without a recent pace, the app cannot tell if your target is realistic, so the plan has no faster sessions. Run easy enough to talk.',
    )
  }
  return {
    plan: made.plan,
    longestKm: made.longestKm,
    problems,
    tooSoon: !dateOk,
    laterDate,
    easierTarget: targetOk || best === null ? null : roundTarget(best, race.distanceKm),
    notes,
  }
}

const clock = (seconds: number) => {
  const two = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  return h ? `${h}:${two(m)}:${two(seconds % 60)}` : `${m}:${two(seconds % 60)}`
}
