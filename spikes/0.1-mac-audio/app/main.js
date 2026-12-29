// Spike 0.1: can a packaged Electron app hear the computer's sound without the screen permission?
// Writes one JSON line per event to $AUDIO_SPIKE_LOG (or the temp folder).
const { app, BrowserWindow, session, systemPreferences } = require('electron')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const logFile = path.join(app.getPath('temp'), 'audio-spike.jsonl')
const testSound = path.join(__dirname, 'test.wav')
const log = (event, data = {}) =>
  fs.appendFileSync(logFile, JSON.stringify({ t: new Date().toISOString(), event, ...data }) + '\n')

app.whenReady().then(async () => {
  fs.writeFileSync(logFile, '')
  log('start', { electron: process.versions.electron, packaged: app.isPackaged, screen: systemPreferences.getMediaAccessStatus('screen') })
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
    log('handler', { audio: request.audioRequested, video: request.videoRequested })
    callback({ video: request.frame, audio: 'loopback' }) // own window as video: no screen capture
  })
  const win = new BrowserWindow({ width: 460, height: 220, title: 'Audio spike', webPreferences: { backgroundThrottling: false } })
  await win.loadFile(path.join(__dirname, 'index.html'))

  // --denied: three tries only, to see what a refused permission looks like
  const denied = process.argv.includes('--denied')
  if (denied) await win.webContents.executeJavaScript(`document.getElementById('s').textContent = "Test: choose Don't Allow when macOS asks."`)
  const deadline = Date.now() + 150_000
  for (let attempt = 1; Date.now() < deadline; attempt++) {
    const sound = spawn('/usr/bin/afplay', ['-v', '0.25', testSound])
    const result = await win.webContents.executeJavaScript('capture(6000)', true).catch((e) => ({ error: String(e) }))
    sound.kill()
    log('attempt', { attempt, ...result, screen: systemPreferences.getMediaAccessStatus('screen') })
    if (result.peak > 0.001) { log('heard'); break }
    if (denied && attempt === 3) break
    await new Promise((r) => setTimeout(r, 4000))
  }
  log('end')
  app.quit()
})
