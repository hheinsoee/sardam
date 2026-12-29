/** @import { Settings, SubtitleBridge } from '../shared/types.js' */
import { BrowserWindow, screen } from 'electron'
import path from 'node:path'

const HEIGHT = 540
/** Room for the control bar, the same as --edge in subtitles.css. */
const EDGE = 60

/** @typedef {NonNullable<Settings['place']>} Place */
/** @typedef {{ x: number, y: number, width: number, height: number }} Box */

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
  return { x: Math.round(left - offsetX), y: Math.round(y), anchor }
}

/** @param {Place} place @param {number} width */
function isOnScreen(place, width) {
  const x = place.x + width / 2
  const y = place.anchor === 'top' ? place.y + EDGE : place.y + HEIGHT - EDGE
  return screen
    .getAllDisplays()
    .some(({ workArea: a }) => x > a.x && x < a.x + a.width && y > a.y && y < a.y + a.height)
}

/** The floating window: a large invisible sheet that lets clicks through, except on the plate and the bar. */
export class SubtitleWindow {
  /** @param {{ place: Place | null, onPlace: (place: Place) => void }} options */
  constructor({ place, onPlace }) {
    const area = screen.getPrimaryDisplay().workArea
    const width = Math.min(1240, area.width)
    const middle = Math.round(area.x + (area.width - width) / 2)
    this.onPlace = onPlace
    this.place =
      place && isOnScreen(place, width)
        ? place
        : { x: middle, y: area.y + area.height - HEIGHT, anchor: /** @type {const} */ ('bottom') }
    /** @type {number[] | null} */
    this.dragFrom = null
    this.window = new BrowserWindow({
      x: this.place.x,
      y: this.place.y,
      width,
      height: HEIGHT,
      show: false,
      // A panel floats above full-screen apps and does not take the keyboard from the meeting.
      ...(process.platform === 'darwin' ? { type: 'panel' } : { skipTaskbar: true }),
      frame: false,
      transparent: true,
      hasShadow: false,
      resizable: false,
      maximizable: false,
      fullscreenable: false,
      enableLargerThanScreen: true,
      acceptFirstMouse: true,
      webPreferences: {
        preload: path.join(import.meta.dirname, '../preload/subtitles.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
      },
    })
    this.window.setAlwaysOnTop(true, 'screen-saver')
    this.window.setVisibleOnAllWorkspaces(true, {
      visibleOnFullScreen: true,
      skipTransformProcessType: true,
    })
    this.catchMouse(false)
  }

  /** @param {boolean} yes */
  catchMouse(yes) {
    this.window.setIgnoreMouseEvents(!yes, { forward: true })
  }

  dragStart() {
    this.dragFrom = this.window.getPosition()
  }

  /** @param {number} dx @param {number} dy */
  dragMove(dx, dy) {
    if (!this.dragFrom) return
    this.window.setPosition(Math.round(this.dragFrom[0] + dx), Math.round(this.dragFrom[1] + dy))
  }

  /** The drag is over: move back on screen if needed. @param {Box} box The plate inside the window. */
  settle(box) {
    const at = this.window.getBounds()
    const plate = {
      x: Math.round(at.x + box.x),
      y: Math.round(at.y + box.y),
      width: Math.round(box.width),
      height: Math.round(box.height),
    }
    this.dragFrom = null
    this.place = placeFor(plate, screen.getDisplayMatching(plate).workArea, box.x)
    this.window.setPosition(this.place.x, this.place.y)
    this.onPlace(this.place)
    return this.place.anchor
  }
}
