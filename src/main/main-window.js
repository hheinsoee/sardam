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
      width: 880,
      height: 620,
      minWidth: 780,
      minHeight: 420,
      show: false,
      title: 'SarDam',
      titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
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
