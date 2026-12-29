/** @import { Settings } from '../shared/types.js' */
/** @typedef {NonNullable<Settings['place']>} Place */
/** @typedef {{ x: number, y: number, width: number, height: number }} Box */

export const HEIGHT = 540
/** Room for the control bar, the same as --edge in subtitles.css. */
export const EDGE = 60

/**
 * A whole number for Electron. Math.round(-0.3) is -0, which setPosition refuses with an error.
 * @param {number} n
 */
export const whole = (n) => Math.round(n) + 0

/**
 * Keeps the plate on screen. In the upper half of the screen it hangs from its top edge and grows
 * down, otherwise it grows up.
 * @param {Box} plate @param {Box} area @param {number} offsetX The plate's place inside the window.
 * @returns {Place}
 */
export function placeFor(plate, area, offsetX) {
  const anchor = plate.y + plate.height / 2 < area.y + area.height / 2 ? 'top' : 'bottom'
  const right = Math.max(area.x + 8, area.x + area.width - plate.width - 8)
  const left = Math.max(area.x + 8, Math.min(right, plate.x))
  const bottom = Math.min(plate.y + plate.height, area.y + area.height - EDGE)
  const y = anchor === 'top' ? Math.max(plate.y, area.y + EDGE) - EDGE : bottom - HEIGHT + EDGE
  return { x: whole(left - offsetX), y: whole(y), anchor }
}
