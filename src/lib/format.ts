const two = (n: number) => String(n).padStart(2, '0')

export function formatDuration(totalSeconds: number) {
  const s = Math.round(totalSeconds)
  const hours = Math.floor(s / 3600)
  const minutes = Math.floor((s % 3600) / 60)
  return hours ? `${hours}:${two(minutes)}:${two(s % 60)}` : `${minutes}:${two(s % 60)}`
}

/** 330 seconds per km -> "5:30" (minutes and seconds per km). */
export function formatPace(secondsPerKm: number) {
  const s = Math.round(secondsPerKm) // round first, so 5:59.7 becomes 6:00 and not 5:60
  return `${Math.floor(s / 60)}:${two(s % 60)}`
}

const longDate = new Intl.DateTimeFormat(undefined, {
  weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
})
const shortDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' })
const weekdayDate = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })

export const formatDate = (date: Date | number) => longDate.format(date)
export const formatShortDate = (date: Date | number) => shortDate.format(date)
export const formatWeekday = (date: Date | number) => weekdayDate.format(date)
export const formatTime = (date: Date | number) => time.format(date)
