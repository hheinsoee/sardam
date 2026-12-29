/** @import { Patch, Release } from '../shared/types.js' */

/** The installer for each kind of computer. The landing page links to the same names. */
export const INSTALLERS = /** @type {Record<string, string>} */ ({
  'darwin-arm64': 'SarDam-mac-arm64.dmg',
})

/** The small file beside an installer, for people who have version `from`. @param {string} computer @param {string} from */
export const patchName = (computer, from) =>
  INSTALLERS[computer].replace(/\.\w+$/, `-from-${from}.tgz`)

const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/

/** @param {string} a @param {string} b */
export function isNewer(a, b) {
  const [x, y] = [a, b].map((version) => version.split('.').map(Number))
  const at = x.findIndex((n, i) => n !== y[i])
  return at >= 0 && x[at] > y[at]
}

/** @param {any} list */
const isTexts = (list) =>
  Array.isArray(list) && list.length > 0 && list.every((t) => typeof t === 'string' && t)
/** @param {any} file */
const isFile = (file) => Number.isInteger(file?.size) && /^[0-9a-f]{64}$/.test(file?.sha256)
/** @param {any} file */
const isInstaller = (file) =>
  isFile(file) && (!file.patch || (isFile(file.patch) && VERSION.test(file.patch.from)))

/** releases.json comes from the internet, so nothing in it is trusted. @param {any} r @returns {r is Release} */
export function isRelease(r) {
  return (
    VERSION.test(r?.version) &&
    /^\d{4}-\d\d-\d\d$/.test(r.date) &&
    isTexts(r.changes?.en) &&
    Object.values(r.changes).every(isTexts) &&
    Object.values(r.files ?? {}).every(isInstaller)
  )
}

/**
 * The releases somebody does not have yet, newest first. One without an installer for this kind of
 * computer does not count.
 * @param {any} data @param {string} version @param {string} computer Such as 'darwin-arm64'.
 * @returns {Release[]}
 */
export function newerReleases(data, version, computer) {
  /** @type {unknown[]} */
  const all = Array.isArray(data?.releases) ? data.releases : []
  return all
    .filter(isRelease)
    .filter((r) => r.files?.[computer] && isNewer(r.version, version))
    .sort((a, b) => (isNewer(a.version, b.version) ? -1 : 1))
}

/**
 * The small files that turn `version` into the newest release, in the order to use them. None when a
 * step is missing, or when together they are not much smaller than the installer.
 * @param {Release[]} releases Everything newer than `version`, newest first.
 * @param {string} version @param {string} computer
 * @returns {(Patch & { version: string })[]}
 */
export function patchesFor(releases, version, computer) {
  const steps = []
  let at = version
  for (const release of [...releases].reverse()) {
    const patch = release.files?.[computer]?.patch
    if (patch?.from !== at) return []
    at = release.version
    steps.push({ ...patch, version: at })
  }
  const installer = releases[0]?.files?.[computer].size ?? 0
  return steps.reduce((sum, { size }) => sum + size, 0) < installer / 2 ? steps : []
}
