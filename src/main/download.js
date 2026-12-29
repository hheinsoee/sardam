import crypto from 'node:crypto'
import { createReadStream } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'

/** This many failures in a row without a single new byte means the connection is really gone. */
const GIVE_UP_AFTER = 5

/** @param {string} file */
export async function sha256(file) {
  const hash = crypto.createHash('sha256')
  await pipeline(createReadStream(file, { highWaterMark: 4 << 20 }), hash)
  return hash.digest('hex')
}

/** Why a download stopped: people need different help for each. */
export class DownloadError extends Error {
  /** @param {'no space' | 'no connection' | 'damaged'} reason */
  constructor(reason) {
    super(reason)
    this.reason = reason
  }
}

/**
 * Downloads one large file. A lost connection continues where it stopped, also after the app was
 * closed. The file appears under its real name only when its content is exactly right.
 * @param {object} options
 * @param {string} options.url
 * @param {string} options.file
 * @param {number} options.size
 * @param {string} options.sha256
 * @param {AbortSignal} options.signal
 * @param {(received: number) => void} options.onProgress
 * @param {(url: string, init: RequestInit) => Promise<Response>} [options.request]
 * @param {number} [options.pause] Milliseconds to wait before another try.
 */
export async function download({ request = fetch, pause = 2000, ...options }) {
  const { url, file, size, signal, onProgress } = options
  const part = `${file}.part`
  await fs.mkdir(path.dirname(file), { recursive: true })
  let received = await fs.stat(part).then(
    (s) => s.size,
    () => 0,
  )
  const disk = await fs.statfs(path.dirname(file))
  if (disk.bavail * disk.bsize < size - received + 200e6) throw new DownloadError('no space')

  for (let failures = 0; received < size;) {
    signal.throwIfAborted()
    const before = received
    try {
      const headers = received ? { Range: `bytes=${received}-` } : undefined
      const response = await request(url, { headers, signal })
      if (response.status === 404) throw new DownloadError('damaged') // trying again cannot help
      if (!response.ok || !response.body) throw new Error(`the server answered ${response.status}`)
      if (received && response.status !== 206) received = 0 // it sends the whole file again
      const output = await fs.open(part, received ? 'a' : 'w')
      try {
        for await (const chunk of /** @type {AsyncIterable<Uint8Array>} */ (
          /** @type {unknown} */ (response.body)
        )) {
          await output.write(chunk)
          received += chunk.length
          onProgress(received)
        }
      } finally {
        await output.close()
      }
    } catch (error) {
      signal.throwIfAborted()
      if (error instanceof DownloadError) throw error
      if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOSPC') {
        throw new DownloadError('no space')
      }
    }
    failures = received > before ? 0 : failures + 1
    if (failures === GIVE_UP_AFTER) throw new DownloadError('no connection')
    if (received < size) await new Promise((done) => setTimeout(done, pause))
  }
  if (received !== size || (await sha256(part)) !== options.sha256) {
    await fs.rm(part)
    throw new DownloadError('damaged')
  }
  await fs.rename(part, file)
}
