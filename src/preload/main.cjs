const { contextBridge, ipcRenderer } = require('electron')

/** @param {string} name @returns {(...args: any[]) => Promise<any>} */
const ask =
  (name) =>
  (...args) =>
    ipcRenderer.invoke(`main:${name}`, ...args)
/** @param {string} name @returns {(...args: any[]) => void} */
const tell =
  (name) =>
  (...args) =>
    ipcRenderer.send(`main:${name}`, ...args)

/** @type {import('../shared/types.js').MainBridge} */
const bridge = {
  state: ask('state'),
  lines: ask('lines'),
  change: tell('change'),
  chooseModel: ask('chooseModel'),
  download: tell('download'),
  stopDownload: tell('stopDownload'),
  openModelsFolder: tell('openModelsFolder'),
  openModelPage: tell('openModelPage'),
  updateList: ask('updateList'),
  onlineLocales: ask('onlineLocales'),
  fetchLocale: ask('fetchLocale'),
  checkUpdate: ask('checkUpdate'),
  downloadUpdate: tell('downloadUpdate'),
  stopUpdate: tell('stopUpdate'),
  installUpdate: tell('installUpdate'),
  openContributor: tell('openContributor'),
  openLink: tell('openLink'),
  toggleListening: tell('toggleListening'),
  save: ask('save'),
  clear: ask('clear'),
  onEvent: (handler) => void ipcRenderer.on('event', (_event, data) => handler(data)),
}
contextBridge.exposeInMainWorld('bridge', bridge)
