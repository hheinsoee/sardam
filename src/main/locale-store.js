/** @import { Locale, LocaleChoice } from '../shared/types.js' */
/** @import { Request } from './online.js' */
import fs from 'node:fs'
import path from 'node:path'
import { ENGLISH, readLocale } from '../core/locales.js'
import { isLocaleCode } from '../shared/languages.js'
import { LOCALES_ON_GITHUB, fetchJson, onMain } from './online.js'

/** The languages of the app itself: the files in locales/, and newer ones that somebody fetched. */
export class LocaleStore {
  /** @type {Map<string, Locale>} */
  #all = new Map()

  /**
   * @param {{ bundled: string, folder: string, version: string, request: Request }} options
   * Every file on GitHub is part of the next version of the app. So fetched ones are kept for one
   * version only, or an old translation would hide a better one.
   */
  constructor({ bundled, folder, version, request }) {
    this.folder = path.join(folder, version)
    this.request = request
    if (fs.existsSync(folder)) {
      for (const old of fs.readdirSync(folder)) {
        if (old !== version) fs.rmSync(path.join(folder, old), { recursive: true, force: true })
      }
    }
    for (const place of [bundled, this.folder]) {
      for (const file of fs.existsSync(place) ? fs.readdirSync(place) : []) {
        if (file.endsWith('.json')) this.#read(path.join(place, file))
      }
    }
  }

  /** @param {string} file */
  #read(file) {
    const code = path.basename(file, '.json')
    try {
      const locale = readLocale(JSON.parse(fs.readFileSync(file, 'utf8')))
      if (locale && isLocaleCode(code)) this.#all.set(code, locale)
    } catch (error) {
      console.error('language:', file, error)
    }
  }

  get codes() {
    return [...this.#all.keys()]
  }

  /** @param {string} code */
  get(code) {
    return this.#all.get(code) ?? ENGLISH
  }

  /** @returns {LocaleChoice[]} */
  get choices() {
    return this.codes
      .map((code) => ({ code, name: this.get(code).name }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  /** Every language on GitHub, by its own name. @returns {Promise<LocaleChoice[]>} */
  async online() {
    const files = /** @type {any} */ (await fetchJson(LOCALES_ON_GITHUB, this.request))
    if (!Array.isArray(files)) throw new Error('this is not a list of files')
    return files
      .map((file) => String(file?.name))
      .filter((name) => name.endsWith('.json'))
      .map((name) => name.slice(0, -5))
      .filter(isLocaleCode)
      .map((code) => {
        const own = new Intl.DisplayNames([code, 'en'], { type: 'language' }).of(code) ?? code
        return { code, name: this.#all.get(code)?.name ?? own }
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  /** Gets the newest file for one language. @param {string} code */
  async fetch(code) {
    const data = await fetchJson(onMain(`locales/${code}.json`), this.request)
    const locale = readLocale(data)
    if (!locale) throw new Error(`${code} cannot be used`)
    fs.mkdirSync(this.folder, { recursive: true })
    fs.writeFileSync(path.join(this.folder, `${code}.json`), JSON.stringify(data))
    this.#all.set(code, locale)
  }
}
