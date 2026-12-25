import { ImportError } from './types.ts'

/*
 * Finds export.xml inside the zip and unpacks it as a stream.
 * Only small pieces of the file are ever in memory at once. Other files in the
 * zip (GPS routes, ECGs, clinical data) are never unpacked.
 */

interface Entry {
  name: string
  method: number
  encrypted: boolean
  compressedSize: number
  size: number
  headerOffset: number
}

const NOT_A_ZIP = 'This is not a readable zip file. Choose the export.zip that Apple Health created.'

async function view(file: Blob, start: number, length: number): Promise<DataView> {
  if (start < 0 || start + length > file.size) throw new ImportError(NOT_A_ZIP)
  return new DataView(await file.slice(start, start + length).arrayBuffer())
}

async function listEntries(file: Blob): Promise<Entry[]> {
  // The zip's table of contents is described by a record at the very end.
  const tailStart = Math.max(0, file.size - 65_557)
  const tail = await view(file, tailStart, file.size - tailStart)
  let eocd = tail.byteLength - 22
  while (eocd >= 0 && tail.getUint32(eocd, true) !== 0x06054b50) eocd--
  if (eocd < 0) throw new ImportError(NOT_A_ZIP)

  let size = tail.getUint32(eocd + 12, true)
  let offset = tail.getUint32(eocd + 16, true)

  // Very large zips use the "zip64" version of the same record.
  if (eocd >= 20 && tail.getUint32(eocd - 20, true) === 0x07064b50) {
    const record = await view(file, Number(tail.getBigUint64(eocd - 12, true)), 56)
    size = Number(record.getBigUint64(40, true))
    offset = Number(record.getBigUint64(48, true))
  }

  const dir = await view(file, offset, size)
  const entries: Entry[] = []
  let p = 0
  while (p + 46 <= dir.byteLength && dir.getUint32(p, true) === 0x02014b50) {
    const nameLength = dir.getUint16(p + 28, true)
    const extraLength = dir.getUint16(p + 30, true)
    const commentLength = dir.getUint16(p + 32, true)
    const entry: Entry = {
      name: new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, nameLength)),
      encrypted: (dir.getUint16(p + 8, true) & 1) === 1,
      method: dir.getUint16(p + 10, true),
      compressedSize: dir.getUint32(p + 20, true),
      size: dir.getUint32(p + 24, true),
      headerOffset: dir.getUint32(p + 42, true),
    }

    let x = p + 46 + nameLength
    const extraEnd = x + extraLength
    while (x + 4 <= extraEnd) {
      const fieldLength = dir.getUint16(x + 2, true)
      if (dir.getUint16(x, true) === 1) {
        let v = x + 4
        const next = () => {
          const value = Number(dir.getBigUint64(v, true))
          v += 8
          return value
        }
        if (entry.size === 0xffffffff) entry.size = next()
        if (entry.compressedSize === 0xffffffff) entry.compressedSize = next()
        if (entry.headerOffset === 0xffffffff) entry.headerOffset = next()
      }
      x += 4 + fieldLength
    }

    entries.push(entry)
    p = extraEnd + commentLength
  }
  return entries
}

function findHealthXml(entries: Entry[]): Entry | undefined {
  const base = (e: Entry) => e.name.split('/').pop()!.toLowerCase()
  const xml = entries.filter((e) => base(e).endsWith('.xml') && !base(e).endsWith('_cda.xml'))
  // Some phone languages translate the file name, so fall back to the biggest XML.
  return xml.find((e) => base(e) === 'export.xml') ?? xml.sort((a, b) => b.size - a.size)[0]
}

export async function openHealthXml(
  file: Blob,
): Promise<{ stream: ReadableStream<Uint8Array<ArrayBuffer>>; size: number }> {
  const entry = findHealthXml(await listEntries(file))
  if (!entry) throw new ImportError('There is no Apple Health export.xml inside this zip.')
  if (entry.encrypted) throw new ImportError('This zip is password protected, so it cannot be read.')
  if (entry.method !== 0 && entry.method !== 8) {
    throw new ImportError('This zip uses a compression type the app cannot read.')
  }

  const header = await view(file, entry.headerOffset, 30)
  if (header.getUint32(0, true) !== 0x04034b50) throw new ImportError(NOT_A_ZIP)
  const start =
    entry.headerOffset + 30 + header.getUint16(26, true) + header.getUint16(28, true)
  const packed = file.slice(start, start + entry.compressedSize)

  if (entry.method === 0) return { stream: packed.stream(), size: entry.size }
  if (typeof DecompressionStream === 'undefined') {
    throw new ImportError('This browser is too old to unpack the file. Please update it and try again.')
  }
  return {
    stream: packed.stream().pipeThrough(new DecompressionStream('deflate-raw')),
    size: entry.size,
  }
}
