/** @import { Update } from '../shared/types.js' */
/** @import { Request } from './online.js' */
import path from 'node:path'
import { INSTALLERS, newerReleases, patchName, patchesFor } from '../core/releases.js'
import { DownloadError, download, sha256 } from './download.js'
import { fetchJson, onMain } from './online.js'
import { patchApp, remove } from './replace-app.js'

const COMPUTER = `${process.platform}-${process.arch}`

/** Finds and downloads new versions of the app. */
export class Updates {
  /** @type {Update | null} */
  current = null
  /** @type {AbortController | null} */
  #stopper = null
  /** The small files with the changes. Empty when the whole installer is needed. @type {ReturnType<typeof patchesFor>} */
  #patches = []
  #patchesFailed = false

  /**
   * @param {object} options
   * @param {string} options.version
   * @param {string} options.folder
   * @param {string | null} options.app The .app that is running. Null when it cannot be changed.
   * @param {Request} options.request
   * @param {(update: Update | null) => void} options.onChange
   */
  constructor({ version, folder, app, request, onChange }) {
    this.version = version
    this.folder = folder
    this.app = app
    this.request = request
    this.onChange = onChange
  }

  /** The new version, when the step is 'ready': the installer, or the app made from the changes. */
  get file() {
    const { version } = /** @type {Update} */ (this.current).releases[0]
    return path.join(this.folder, this.#patches.length ? 'SarDam.app' : `SarDam-${version}.dmg`)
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
      const usePatches = this.app && !this.#patchesFailed
      this.#patches = usePatches ? patchesFor(releases, this.version, COMPUTER) : []
      const size = this.#size(releases)
      this.current = size ? { releases, step: 'new', received: 0, size, problem: null } : null
      if (!this.current) await this.clear() // the last update
      this.onChange(this.current)
      return this.current ? 'new' : 'newest'
    } catch (error) {
      console.error('updates:', error)
      return 'no connection'
    }
  }

  /** @param {Update['releases']} releases */
  #size(releases) {
    const installer = releases[0]?.files?.[COMPUTER].size ?? 0
    return this.#patches.reduce((sum, { size }) => sum + size, 0) || installer
  }

  async download() {
    if (this.current?.step !== 'new') return
    const stopper = (this.#stopper = new AbortController())
    this.#set({ step: 'downloading', problem: null })
    try {
      if (this.#patches.length) {
        await this.#downloadPatches(stopper.signal).catch((error) => {
          stopper.signal.throwIfAborted()
          if (error instanceof DownloadError && error.reason !== 'damaged') throw error
          console.error('small update:', error)
          this.#dropPatches()
        })
      }
      if (!this.#patches.length) await this.#downloadInstaller(stopper.signal)
      stopper.signal.throwIfAborted()
      this.#set({ step: 'ready', received: this.current.size })
    } catch (error) {
      if (stopper.signal.aborted) return this.#set({ step: 'new' })
      console.error('update:', error)
      const problem = error instanceof DownloadError ? error.reason : 'no connection'
      this.#set({ step: 'new', problem })
    }
  }

  /** @param {AbortSignal} signal */
  async #downloadPatches(signal) {
    const files = []
    let before = 0
    for (const { version, from, size, sha256 } of this.#patches) {
      const name = patchName(COMPUTER, from)
      const file = path.join(this.folder, name)
      await this.#get({ version, name, file, size, sha256, signal, before })
      files.push(file)
      before += size
    }
    await patchApp(/** @type {string} */ (this.app), files, this.file)
  }

  /** @param {AbortSignal} signal */
  async #downloadInstaller(signal) {
    const { version, files } = /** @type {Update} */ (this.current).releases[0]
    const { size, sha256 } = /** @type {{ size: number, sha256: string }} */ (files?.[COMPUTER])
    const name = INSTALLERS[COMPUTER]
    await this.#get({ version, name, file: this.file, size, sha256, signal, before: 0 })
  }

  /**
   * One file of a release, unless it is here already.
   * @param {{ version: string, name: string, file: string, size: number, sha256: string, signal: AbortSignal, before: number }} options
   */
  async #get({ version, name, before, ...wanted }) {
    const found = await sha256(wanted.file).catch(() => '')
    if (found === wanted.sha256) return
    let shownAt = 0
    await download({
      ...wanted,
      url: `https://github.com/hheinsoee/sardam/releases/download/v${version}/${name}`,
      request: this.request,
      onProgress: (received) => {
        if (Date.now() - shownAt < 300) return
        shownAt = Date.now()
        this.#set({ received: before + received })
      },
    })
  }

  /**
   * Goes back to the start, with the whole installer in place of the small files.
   * @returns {boolean} false when it was the installer already.
   */
  useInstaller() {
    if (!this.#patches.length) return false
    this.#dropPatches()
    this.#set({ step: 'new' })
    return true
  }

  #dropPatches() {
    this.#patchesFailed = true
    this.#patches = []
    this.#set({ received: 0, size: this.#size(this.current?.releases ?? []) })
  }

  /** Deletes what was downloaded. */
  clear() {
    return remove(this.folder)
  }

  installing() {
    this.#set({ step: 'installing' })
  }

  stop() {
    this.#stopper?.abort()
  }
}
