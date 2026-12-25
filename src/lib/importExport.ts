import { RunScanner } from './runScanner.ts'
import { ImportError, type Run } from './types.ts'
import { openHealthXml } from './zip.ts'

const CUT_SHORT = 'This export is damaged or incomplete. Nothing was saved. Try exporting it from Apple Health again.'

/** Reads the whole export as a stream and returns only the running workouts. */
export async function readRuns(
  file: Blob,
  onProgress: (fraction: number, runsFound: number) => void = () => {},
): Promise<Run[]> {
  const { stream, size } = await openHealthXml(file)
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  const scanner = new RunScanner()
  let bytes = 0

  while (true) {
    let chunk
    try {
      chunk = await reader.read()
    } catch {
      throw new ImportError(CUT_SHORT)
    }
    if (chunk.done) break
    bytes += chunk.value.byteLength
    scanner.push(decoder.decode(chunk.value, { stream: true }))
    onProgress(size ? Math.min(1, bytes / size) : 0, scanner.count)
  }
  scanner.push(decoder.decode())

  if (!scanner.isHealthData) {
    throw new ImportError('The zip opened, but it does not contain Apple Health data.')
  }
  const runs = scanner.finish()
  if (!runs || bytes !== size) throw new ImportError(CUT_SHORT)
  return runs
}
