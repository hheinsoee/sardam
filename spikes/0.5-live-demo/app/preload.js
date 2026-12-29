const { contextBridge, ipcRenderer } = require('electron')
const ask = (name) => (...args) => ipcRenderer.invoke(name, ...args), tell = (name) => (...args) => ipcRenderer.send(name, ...args)
contextBridge.exposeInMainWorld('demo', {
  ready: ask('ready'), openSettings: ask('settings'), begin: ask('begin'), anchor: ask('anchor'), settle: ask('settle'),
  speech: tell('speech'), partial: tell('partial'), quiet: tell('quiet'), state: tell('state'), hide: tell('hide'),
  catchMouse: tell('catch-mouse'), dragStart: tell('drag-start'), dragMove: tell('drag-move'),
  onEvent: (handler) => ipcRenderer.on('event', (_event, data) => handler(data)),
})
