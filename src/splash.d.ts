/** The loading screen, defined in index.html. */
interface Window {
  splash?: { done: () => Promise<void>; fail: () => void }
}
