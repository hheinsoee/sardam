/** @import { Box, Place } from '../core/place.js' */
import { BrowserWindow, screen } from 'electron'
import path from 'node:path'
import { EDGE, HEIGHT, placeFor, whole } from '../core/place.js'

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
      // A panel floats above full-screen apps and does not take the keyboard from them.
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
    this.window.setPosition(whole(this.dragFrom[0] + dx), whole(this.dragFrom[1] + dy))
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
