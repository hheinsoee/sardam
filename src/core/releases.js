/** @import { Release } from '../shared/types.js' */

/** The installer for each kind of computer. The landing page links to the same names. */
export const INSTALLERS = /** @type {Record<string, string>} */ ({
  'darwin-arm64': 'SarDam-mac-arm64.dmg',
})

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

/** releases.json comes from the internet, so nothing in it is trusted. @param {any} r @returns {r is Release} */
export function isRelease(r) {
  return (
    /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(r?.version) &&
    /^\d{4}-\d\d-\d\d$/.test(r.date) &&
    isTexts(r.changes?.en) &&
    Object.values(r.changes).every(isTexts) &&
    Object.values(r.files ?? {}).every(isFile)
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
