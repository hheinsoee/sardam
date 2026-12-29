// Replaces the running app on macOS with the one in a .dmg file, whose SHA-256 was checked before.
// Electron's own updater needs an Apple certificate, which we do not have (D17).
import { execFile, spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)

/**
 * The old app stays in place until the new one is complete, and comes back if the exchange fails.
 * @param {string} dmg @param {string} app The path of the running .app.
 * @returns {Promise<string>} A folder with the old app, to delete after it has quit.
 */
export async function replaceApp(dmg, app) {
  // Beside the app, because a rename is only instant on the same disk. This fails when the app was
  // opened from the .dmg itself, or when this user may not change the folder.
  const work = await fs.mkdtemp(path.join(path.dirname(app), '.sardam-update-'))
  const [disk, next, old] = ['disk', 'new.app', 'old.app'].map((name) => path.join(work, name))
  try {
    await fs.mkdir(disk)
    await run('/usr/bin/hdiutil', ['attach', dmg, '-nobrowse', '-readonly', '-mountpoint', disk])
    try {
      await run('/usr/bin/ditto', [path.join(disk, 'SarDam.app'), next])
    } finally {
      await run('/usr/bin/hdiutil', ['detach', disk, '-force'])
    }
    await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', next])
    await fs.rename(app, old)
    await fs.rename(next, app).catch(async (error) => {
      await fs.rename(old, app)
      throw error
    })
    return work
  } catch (error) {
    // Not fs.rm: inside Electron it takes app.asar for a folder.
    await run('/bin/rm', ['-rf', work])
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
