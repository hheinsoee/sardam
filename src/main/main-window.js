/** @import { MainView } from '../shared/types.js' */
import { BrowserWindow } from 'electron'
import path from 'node:path'
import { ORIGIN } from './pages.js'

/** A normal window with the transcript, the settings and the model setup. Made when needed, gone when closed. */
export class MainWindow {
  /** @param {{ onFocus: () => void }} options */
  constructor({ onFocus }) {
    this.onFocus = onFocus
    /** @type {BrowserWindow | null} */
    this.window = null
  }

  /** @param {MainView} [view] */
  open(view) {
    if (this.window) {
      this.window.show()
      if (view) this.window.webContents.send('event', { type: 'open', view })
      return
    }
    const window = new BrowserWindow({
      width: 820,
      height: 580,
      minWidth: 700,
      minHeight: 380,
      show: false,
      title: 'SarDam',
      titleBarStyle: process.platform === 'darwin' ? 'hidden' : 'default',
      trafficLightPosition: { x: 14, y: 13 }, // in the middle of our 40 px header
      webPreferences: {
        preload: path.join(import.meta.dirname, '../preload/main.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    })
    this.window = window
    window.on('focus', this.onFocus)
    window.on('closed', () => (this.window = null))
    window.once('ready-to-show', () => window.show())
    window.loadURL(`${ORIGIN}/renderer/main.html${view ? `#${view}` : ''}`)
  }
}
