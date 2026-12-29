const { contextBridge, ipcRenderer } = require('electron')

/** @param {string} name @returns {(...args: any[]) => Promise<any>} */
const ask =
  (name) =>
  (...args) =>
    ipcRenderer.invoke(`subtitles:${name}`, ...args)
/** @param {string} name @returns {(...args: any[]) => void} */
const tell =
  (name) =>
  (...args) =>
    ipcRenderer.send(`subtitles:${name}`, ...args)

/** @type {import('../shared/types.js').SubtitleBridge} */
const bridge = {
  state: ask('state'),
  change: tell('change'),
  begin: ask('begin'),
  partial: tell('partial'),
  speech: tell('speech'),
  quiet: tell('quiet'),
  listening: tell('listening'),
  askForMicrophone: ask('askForMicrophone'),
  openPrivacySettings: tell('openPrivacySettings'),
  openMainWindow: tell('openMainWindow'),
  hide: tell('hide'),
  catchMouse: tell('catchMouse'),
  dragStart: tell('dragStart'),
  dragMove: tell('dragMove'),
  settle: ask('settle'),
  onEvent: (handler) => void ipcRenderer.on('event', (_event, data) => handler(data)),
}
contextBridge.exposeInMainWorld('bridge', bridge)
