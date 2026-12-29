// Replaces the running app on macOS with a new one, from files whose SHA-256 was checked before.
// Electron's own updater needs an Apple certificate, which we do not have (D17).
import { execFile, spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
/** @param {string} app */
const verify = (app) => run('/usr/bin/codesign', ['--verify', '--deep', '--strict', app])

/** Deletes a folder that may have an app in it. @param {string} folder */
export async function remove(folder) {
  // Inside Electron, fs.rm takes app.asar for a folder.
  if (process.platform === 'darwin') await run('/bin/rm', ['-rf', folder])
  else await fs.rm(folder, { recursive: true, force: true })
}

/**
 * Makes the new app from a copy of this one and the files that changed (D23). The signature covers
 * every file, and each patch brings the signature of its version. So this fails unless the result is
 * exactly the released app, whatever happened to the old one.
 * @param {string} app @param {string[]} patches In the order to use them. @param {string} next
 */
export async function patchApp(app, patches, next) {
  await remove(next)
  await run('/bin/cp', ['-Rpc', app, next]) // -c: on the same disk the copy takes no space
  // The mark of a browser download is about the old version. macOS would block the new one for it.
  await run('/usr/bin/xattr', ['-dr', 'com.apple.quarantine', next])
  for (const patch of patches) await run('/usr/bin/tar', ['-xzUf', patch, '-C', next])
  await verify(next)
}

/**
 * The old app stays in place until the new one is complete, and comes back if the exchange fails.
 * @param {string} source The .dmg, or an app from patchApp. @param {string} app The path of the running .app.
 * @returns {Promise<string>} A folder with the old app, to delete after it has quit.
 */
export async function replaceApp(source, app) {
  // Beside the app, because a rename is only instant on the same disk. This fails when the app was
  // opened from the .dmg itself, or when this user may not change the folder.
  const work = await fs.mkdtemp(path.join(path.dirname(app), '.sardam-update-'))
  const [disk, next, old] = ['disk', 'new.app', 'old.app'].map((name) => path.join(work, name))
  try {
    if (source.endsWith('.app')) await run('/bin/cp', ['-Rpc', source, next])
    else {
      await fs.mkdir(disk)
      await run('/usr/bin/hdiutil', [
        'attach',
        source,
        '-nobrowse',
        '-readonly',
        '-mountpoint',
        disk,
      ])
      try {
        await run('/usr/bin/ditto', [path.join(disk, 'SarDam.app'), next])
      } finally {
        await run('/usr/bin/hdiutil', ['detach', disk, '-force'])
      }
    }
    await verify(next)
    await fs.rename(app, old)
    await fs.rename(next, app).catch(async (error) => {
      await fs.rename(old, app)
      throw error
    })
    return work
  } catch (error) {
    await remove(work)
    throw error
  }
}

/** Opens the app again after this one has quit, the way the Finder does. @param {string} app @param {string} work */
export function reopenAfterQuit(app, work) {
  const script =
    'while kill -0 "$0" 2>/dev/null; do sleep 0.2; done; rm -rf "$2"; /usr/bin/open "$1"'
  const options = /** @type {const} */ ({ detached: true, stdio: 'ignore' })
  spawn('/bin/sh', ['-c', script, String(process.pid), app, work], options).unref()
}
