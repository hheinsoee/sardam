/** @import { Settings } from '../shared/types.js' */
import fs from 'node:fs'
import { parseSettings } from '../core/settings.js'

/** @param {string} file @param {Settings} fallback */
export function loadSettings(file, fallback) {
  let text
  try {
    text = fs.readFileSync(file, 'utf8')
  } catch {
    return fallback // first launch
  }
  try {
    return parseSettings(JSON.parse(text), fallback)
  } catch {
    fs.renameSync(file, `${file}.damaged`) // kept, in case someone wants to look at it
    return fallback
  }
}

/** Writes to a second file first, so a crash cannot leave half a file. @param {string} file @param {Settings} settings */
export function saveSettings(file, settings) {
  fs.writeFileSync(`${file}.new`, JSON.stringify(settings, null, 2))
  fs.renameSync(`${file}.new`, file)
}
