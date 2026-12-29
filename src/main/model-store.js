/** @import { CatalogueModel, Model, ModelProblem, ModelRole, ModelState } from '../shared/types.js' */
import { constants } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { MODELS, kindOf } from '../core/models.js'
import { sha256 } from './download.js'
import { readGguf } from './gguf.js'

/** The folder with the models. People may also put files there themselves. */
export class ModelStore {
  /** @param {string} folder @param {CatalogueModel[]} [known] */
  constructor(folder, known = MODELS) {
    this.folder = folder
    this.known = known
    /** Hashing takes a moment, so results are kept until the file's size or date changes. @type {Record<string, { size: number, changed: number, sha256: string }>} */
    this.checked = {}
    this.cacheFile = path.join(folder, '.checked.json')
  }

  /** @param {string} file @returns {Promise<Model | ModelProblem>} */
  async identify(file) {
    const { size, mtimeMs: changed } = await fs.stat(file)
    const handle = await fs.open(file)
    const start = Buffer.alloc(4)
    await handle.read(start, 0, 4, 0).finally(() => handle.close())
    const format = start.toString('latin1')
    const place = { file: path.basename(file), path: file, size }

    if (this.known.some((m) => m.size === size)) {
      let entry = this.checked[file]
      if (entry?.size !== size || entry.changed !== changed) {
        entry = { size, changed, sha256: await sha256(file) }
        this.checked[file] = entry
      }
      const model = this.known.find((m) => m.sha256 === entry.sha256)
      if (model) {
        const { id, role, kind, name, prompt } = model
        return { id, role, kind, name, prompt, ...place }
      }
    }
    if (format === 'lmgg') {
      const isShort = this.known.some((m) => m.role === 'speech' && size <= m.size)
      return isShort ? 'incomplete' : 'unsupported'
    }
    if (format !== 'GGUF') return 'unsupported'
    const about = await readGguf(file)
    if (!about.complete) return 'incomplete'
    if (this.known.some((m) => m.size === size)) return 'incomplete' // the right size with the wrong content
    const kind = kindOf(about)
    const name = about.name || path.basename(file, path.extname(file))
    return kind ? { id: null, role: 'translation', kind, name, ...place } : 'unsupported'
  }

  /**
   * @param {{ speech?: string, translation?: string }} [chosen] File names of the models to use.
   * @returns {Promise<Pick<ModelState, 'installed' | 'ready' | 'problems'>>}
   */
  async scan(chosen = {}) {
    await fs.mkdir(this.folder, { recursive: true })
    const saved = await fs.readFile(this.cacheFile, 'utf8').then(JSON.parse, () => null)
    if (saved && typeof saved === 'object') this.checked = { ...saved, ...this.checked }
    /** @type {Model[]} */
    const found = []
    /** @type {ModelState['problems']} */
    const problems = []
    for (const name of (await fs.readdir(this.folder)).sort()) {
      if (name.startsWith('.') || !/\.(bin|gguf)$/i.test(name)) continue
      const model = await this.identify(path.join(this.folder, name))
      if (typeof model === 'string') problems.push({ file: name, problem: model })
      else found.push(model)
    }
    await fs.writeFile(this.cacheFile, JSON.stringify(this.checked))
    // Models on our list come first, in the same order.
    const rank = (/** @type {Model} */ m) =>
      m.id ? this.known.findIndex((k) => k.id === m.id) : this.known.length
    found.sort((a, b) => rank(a) - rank(b))
    const pick = (/** @type {ModelRole} */ role) => {
      const options = found.filter((m) => m.role === role)
      return options.find((m) => m.file === chosen[role]) ?? options[0] ?? null
    }
    return {
      installed: found,
      ready: { speech: pick('speech'), translation: pick('translation') },
      problems,
    }
  }

  /** Copies a file the user chose into the folder. @param {string} file @returns {Promise<Model | ModelProblem>} */
  async add(file) {
    const model = await this.identify(file)
    if (typeof model === 'string') return model
    await fs.mkdir(this.folder, { recursive: true })
    const target = path.join(this.folder, path.basename(file))
    if (path.resolve(file) === target) return model
    const unfinished = path.join(this.folder, `.${path.basename(file)}.part`)
    try {
      // On macOS this makes a clone, which is instant and needs no extra space.
      await fs.copyFile(file, unfinished, constants.COPYFILE_FICLONE)
      await fs.rename(unfinished, target)
    } finally {
      await fs.rm(unfinished, { force: true })
    }
    return model
  }
}
