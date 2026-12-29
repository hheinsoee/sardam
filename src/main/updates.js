/** @import { Update } from '../shared/types.js' */
/** @import { Request } from './online.js' */
import fs from 'node:fs/promises'
import path from 'node:path'
import { INSTALLERS, newerReleases } from '../core/releases.js'
import { DownloadError, download, sha256 } from './download.js'
import { fetchJson, onMain } from './online.js'

const COMPUTER = `${process.platform}-${process.arch}`

/** Finds and downloads new versions of the app. */
export class Updates {
  /** @type {Update | null} */
  current = null
  /** @type {AbortController | null} */
  #stopper = null

  /** @param {{ version: string, folder: string, request: Request, onChange: (update: Update | null) => void }} options */
  constructor({ version, folder, request, onChange }) {
    this.version = version
    this.folder = folder
    this.request = request
    this.onChange = onChange
  }

  get file() {
    return path.join(this.folder, `SarDam-${this.current?.releases[0].version}.dmg`)
  }

  /** @param {Partial<Update>} next */
  #set(next) {
    if (this.current) this.onChange((this.current = { ...this.current, ...next }))
  }

  /** @returns {Promise<'new' | 'newest' | 'no connection'>} */
  async check() {
    if (this.current && this.current.step !== 'new') return 'new' // do not disturb a download
    try {
      const data = await fetchJson(onMain('releases.json'), this.request)
      const releases = newerReleases(data, this.version, COMPUTER)
      const size = releases[0]?.files?.[COMPUTER].size
      this.current = size ? { releases, step: 'new', received: 0, size, problem: null } : null
      if (!this.current) await fs.rm(this.folder, { recursive: true, force: true }) // the last installer
      this.onChange(this.current)
      return this.current ? 'new' : 'newest'
    } catch (error) {
      console.error('updates:', error)
      return 'no connection'
    }
  }

  async download() {
    if (this.current?.step !== 'new') return
    const { version, files } = this.current.releases[0]
    const wanted = /** @type {{ size: number, sha256: string }} */ (files?.[COMPUTER])
    const stopper = (this.#stopper = new AbortController())
    let shownAt = 0
    this.#set({ step: 'downloading', problem: null })
    try {
      const isHere = await sha256(this.file).then(
        (found) => found === wanted.sha256,
        () => false,
      )
      if (!isHere) {
        await download({
          ...wanted,
          url: `https://github.com/hheinsoee/sardam/releases/download/v${version}/${INSTALLERS[COMPUTER]}`,
          file: this.file,
          signal: stopper.signal,
          request: this.request,
          onProgress: (received) => {
            if (Date.now() - shownAt < 300) return
            shownAt = Date.now()
            this.#set({ received })
          },
        })
      }
      this.#set({ step: 'ready', received: wanted.size })
    } catch (error) {
      if (stopper.signal.aborted) return this.#set({ step: 'new' })
      console.error('update:', error)
      const problem = error instanceof DownloadError ? error.reason : 'no connection'
      this.#set({ step: 'new', problem })
    }
  }

  installing() {
    this.#set({ step: 'installing' })
  }

  stop() {
    this.#stopper?.abort()
  }
}
