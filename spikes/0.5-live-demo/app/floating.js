// The floating subtitle window and the menu bar button. No speech or translation here.
const { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, screen } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const HEIGHT = 540, EDGE = 60 // EDGE: room for the control bar, the same as --edge in index.html
const placeFile = () => path.join(app.getPath('userData'), 'place.json')

/** Keeps the plate on screen. In the upper half of the screen it hangs from its top edge and grows down, otherwise it grows up. */
function placeFor(plate, area, offsetX) {
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v))
  const anchor = plate.y + plate.height / 2 < area.y + area.height / 2 ? 'top' : 'bottom'
  const left = clamp(plate.x, area.x + 8, Math.max(area.x + 8, area.x + area.width - plate.width - 8))
  const y = anchor === 'top' ? Math.max(plate.y, area.y + EDGE) - EDGE : Math.min(plate.y + plate.height, area.y + area.height - EDGE) - HEIGHT + EDGE
  return { x: Math.round(left - offsetX), y: Math.round(y), anchor }
}

function createFloatingWindow({ show }) {
  const area = screen.getPrimaryDisplay().workArea, width = Math.min(1240, area.width)
  let place = { x: Math.round(area.x + (area.width - width) / 2), y: area.y + area.height - HEIGHT, anchor: 'bottom' }
  try {
    const old = JSON.parse(fs.readFileSync(placeFile(), 'utf8')), centre = { x: old.x + width / 2, y: old.anchor === 'top' ? old.y + EDGE : old.y + HEIGHT - EDGE }
    if (screen.getAllDisplays().some(({ workArea: a }) => centre.x > a.x && centre.x < a.x + a.width && centre.y > a.y && centre.y < a.y + a.height)) place = old
  } catch {} // first launch, or the file is damaged: use the default place
  // A panel floats above full-screen apps and does not take the keyboard away from the meeting.
  const win = new BrowserWindow({ x: place.x, y: place.y, width, height: HEIGHT, title: 'Live Demo', show: false, type: 'panel', frame: false, transparent: true, hasShadow: false,
    resizable: false, maximizable: false, fullscreenable: false, enableLargerThanScreen: true, acceptFirstMouse: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, backgroundThrottling: false } })
  win.setAlwaysOnTop(true, 'screen-saver')
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
  win.setIgnoreMouseEvents(true, { forward: true })
  if (show) win.once('ready-to-show', () => win.showInactive())
  let from = null
  ipcMain.on('catch-mouse', (_e, yes) => win.setIgnoreMouseEvents(!yes, { forward: true }))
  ipcMain.on('drag-start', () => { from = win.getPosition() })
  ipcMain.on('drag-move', (_e, dx, dy) => from && win.setPosition(Math.round(from[0] + dx), Math.round(from[1] + dy)))
  ipcMain.handle('anchor', () => place.anchor)
  ipcMain.handle('settle', (_e, r) => {
    const b = win.getBounds(), plate = { x: Math.round(b.x + r.x), y: Math.round(b.y + r.y), width: Math.round(r.width), height: Math.round(r.height) }
    place = placeFor(plate, screen.getDisplayMatching(plate).workArea, r.x); from = null
    win.setPosition(place.x, place.y); fs.writeFileSync(placeFile(), JSON.stringify(place)); return place.anchor
  })
  return win
}

/** One click turns subtitles on or off. A right click opens the menu. */
function createMenuBarButton(win, ready) {
  const icon = (name) => { const i = nativeImage.createFromPath(path.join(__dirname, `${name}Template.png`)); i.setTemplateImage(true); return i }
  const icons = { off: icon('off'), on: icon('on') }, tray = new Tray(icons.off)
  tray.setIgnoreDoubleClickEvents(true) // otherwise a fast second click is lost
  let state = { on: false, language: 'ja' }
  const run = (code) => win.webContents.executeJavaScript(code, true) // counts as a click, which macOS sound capture needs
  const turnOn = () => { win.showInactive(); ready.then(() => run('turnOn()'), () => {}) }
  const turnOff = () => { run('turnOff()'); win.hide() }
  const paint = () => { tray.setImage(state.on ? icons.on : icons.off); tray.setToolTip(state.on ? 'Subtitles are on. Click to stop' : 'Click to start subtitles') }
  const language = (id, label) => ({ label, type: 'radio', checked: state.language === id, click: () => win.webContents.send('event', { type: 'language', language: id }) })
  tray.on('click', () => (state.on ? turnOff() : turnOn()))
  tray.on('right-click', () => tray.popUpContextMenu(Menu.buildFromTemplate([
    { label: state.on ? 'Stop Subtitles' : 'Start Subtitles', click: state.on ? turnOff : turnOn },
    { label: win.isVisible() ? 'Hide Window' : 'Show Window', click: () => (win.isVisible() ? win.hide() : win.showInactive()) },
    { type: 'separator' }, language('ja', 'Japanese'), language('en', 'English'),
    { type: 'separator' }, { label: 'Quit Live Demo', click: () => app.quit() },
  ])))
  ipcMain.on('state', (_e, next) => { state = next; paint() })
  ipcMain.on('hide', () => win.hide())
  app.on('activate', () => win.showInactive()) // Dock icon
  paint(); return tray
}
module.exports = { createFloatingWindow, createMenuBarButton, placeFor, HEIGHT, EDGE }
