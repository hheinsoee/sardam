/** @import { CatalogueModel } from '../shared/types.js' */
import crypto from 'node:crypto'
import fs from 'node:fs'
import { MODELS, readList } from '../core/models.js'

/** Changes when a new version of the app brings another list, or while somebody edits models.json. */
const OURS = crypto.createHash('sha256').update(JSON.stringify(MODELS)).digest('hex')

/** The list fetched last time, unless the app itself has got a new one since. @param {string} file */
export function loadList(file) {
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'))
    return (saved.insteadOf === OURS && readList(saved)) || MODELS
  } catch {
    return MODELS // never fetched
  }
}

/** @param {string} file @param {CatalogueModel[]} models */
export function saveList(file, models) {
  fs.writeFileSync(`${file}.new`, JSON.stringify({ insteadOf: OURS, models }))
  fs.renameSync(`${file}.new`, file)
}
