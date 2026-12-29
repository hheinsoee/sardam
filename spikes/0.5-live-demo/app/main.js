// Spike 0.5: computer sound -> speech to text -> Burmese, live. Mac only, paths come from paths.json.
const { app, ipcMain, session, shell } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { Engines } = require('./engines.js')
const { LiveText } = require('./sentences.js')
const { createFloatingWindow, createMenuBarButton } = require('./floating.js')

const engines = new Engines(JSON.parse(fs.readFileSync(path.join(__dirname, 'paths.json'), 'utf8')))
const logFile = path.join(app.getPath('temp'), process.env.LIVE_DEMO_WAV ? 'live-demo-selftest.jsonl' : 'live-demo.jsonl') // text and timings only, never sound
let queue = Promise.resolve(), live = null, language = 'ja', partial = null, tray = null // tray: a global, or macOS removes the button

app.whenReady().then(async () => {
  fs.writeFileSync(logFile, '')
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => callback({ video: request.frame, audio: 'loopback' }))
  const win = createFloatingWindow({ show: !process.env.LIVE_DEMO_WAV })
  const send = (type, data) => win.isDestroyed() || win.webContents.send('event', { type, ...data })
  const log = (data) => fs.appendFileSync(logFile, JSON.stringify({ at: Date.now(), ...data }) + '\n')
  // Everything runs in order: recognise, join, translate. One failure does not stop the next job.
  const enqueue = (job) => (queue = queue.then(job).catch((e) => { log({ error: e.stack }); send('error', { message: e.message }) }))
  const translate = async (parts, how) => {
    for (const original of parts) {
      const burmese = await engines.translate(original, language)
      send('sentence', { original, burmese }); log({ how, original, burmese })
    }
    send('held', { text: live.preview })
  }
  const ready = engines.start().then(() => engines.translate('はい。', 'ja')) // load both models before the first word
  ready.catch(() => {})
  ipcMain.handle('ready', () => ready.then(() => null, (e) => e.message))
  ipcMain.handle('settings', () => shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture'))
  ipcMain.handle('begin', (_event, lang) => enqueue(async () => { language = lang; live = new LiveText(lang); await engines.translate('OK.', lang) }))
  // While someone speaks, the sound so far arrives again and again. If we fall behind, only the newest copy is recognised.
  ipcMain.on('partial', (_event, segment) => {
    if (partial) return void (partial.segment = segment)
    const mine = (partial = { segment })
    enqueue(async () => {
      if (partial === mine) partial = null
      const text = mine.segment && (await engines.listen(new Int16Array(mine.segment.pcm), language))
      if (text) await translate(live.speaking(text), 'while speaking')
    })
  })
  ipcMain.on('speech', (_event, segment) => {
    if (partial) partial = partial.segment = null // the finished sound replaces any copy still waiting
    enqueue(async () => {
      const text = await engines.listen(new Int16Array(segment.pcm), language)
      log({ heard: text, seconds: segment.seconds, reason: segment.reason })
      await translate(live.paused(text ?? '', segment.reason === 'too long'), segment.reason)
    })
  })
  ipcMain.on('quiet', () => enqueue(() => live && translate(live.quiet(), 'quiet')))
  tray = createMenuBarButton(win, ready)
  await win.loadFile(path.join(__dirname, 'index.html'))
  if (process.env.LIVE_DEMO_WAV) require('./selftest.js')(win, () => queue)
})
app.on('window-all-closed', () => { fs.appendFileSync(logFile, JSON.stringify({ at: Date.now(), closed: true }) + '\n'); app.quit() })
app.on('will-quit', () => engines.stop())
