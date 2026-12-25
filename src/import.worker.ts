import { saveRuns } from './lib/db.ts'
import { readRuns } from './lib/importExport.ts'
import { ImportError, type WorkerMessage } from './lib/types.ts'

/* Runs in the background so the screen stays responsive during a big import. */

const send = (message: WorkerMessage) => self.postMessage(message)

self.onmessage = async (event: MessageEvent<File>) => {
  try {
    let lastUpdate = 0
    const runs = await readRuns(event.data, (fraction, runsFound) => {
      const now = performance.now()
      if (now - lastUpdate < 150) return
      lastUpdate = now
      send({ type: 'progress', fraction, runsFound })
    })
    send({ type: 'done', found: runs.length, added: await saveRuns(runs) })
  } catch (error) {
    console.error(error)
    send({
      type: 'error',
      message:
        error instanceof ImportError
          ? error.message
          : 'The import stopped unexpectedly and nothing was saved. Check that your device has free space, then try again.',
    })
  }
}
