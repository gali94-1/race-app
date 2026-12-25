/** The loading screen, defined in index.html. */
interface Window {
  splash?: {
    /** Remembers the race to count down to, for this and later openings. */
    setRace: (race: { name: string; date: string } | null) => void
    done: () => Promise<void>
    fail: () => void
  }
}
