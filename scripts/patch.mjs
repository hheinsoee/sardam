// Makes the small file for people who have the version before: only what changed in the app (D23).
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

/**
 * Every file, link and folder in an app, with everything that has to be the same. Links are not followed.
 * @param {string} app @param {string} [folder]
 * @returns {Map<string, string>}
 */
export function contents(app, folder = '') {
  const found = new Map()
  for (const { name } of fs.readdirSync(path.join(app, folder), { withFileTypes: true })) {
    const inApp = path.join(folder, name)
    const file = path.join(app, inApp)
    const info = fs.lstatSync(file)
    let inside = ''
    if (info.isSymbolicLink()) inside = fs.readlinkSync(file)
    if (info.isFile()) {
      inside = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
    }
    found.set(inApp, `${info.mode} ${inside}`)
    if (info.isDirectory()) for (const [at, what] of contents(app, inApp)) found.set(at, what)
  }
  return found
}

/**
 * @param {string} old @param {string} next Two .app folders. @param {string} file The .tgz to write.
 * @returns {boolean} false when something was removed. Then everybody gets the whole installer.
 */
export function makePatch(old, next, file) {
  const [before, after] = [contents(old), contents(next)]
  if ([...before.keys()].some((name) => !after.has(name))) return false
  const changed = [...after.keys()].filter((name) => before.get(name) !== after.get(name))
  execFileSync('/usr/bin/tar', ['-czf', file, '--no-recursion', '-C', next, '-T', '-'], {
    input: changed.join('\n'),
  })
  return true
}
