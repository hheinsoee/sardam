// Runs the real app with a sound file in place of the computer's sound, prints the lines and saves pictures.
// macOS or Windows, for developers: pnpm exec electron scripts/try-app.mjs <speech.wav> '{"language":"en","target":"my"}' <folder for pictures>
// It uses the models in the app's own folder, but separate settings.
import { BrowserWindow, app } from 'electron'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const [wav, settings, pictures] = process.argv.slice(-3)
const models = path.join(app.getPath('appData'), 'SarDam', 'models')
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'try-app-'))
fs.symlinkSync(models, path.join(data, 'models'))
fs.writeFileSync(path.join(data, 'settings.json'), settings)
app.setPath('userData', data)
await import('../src/main/index.js')

/** @param {number} ms */
const wait = (ms) => new Promise((done) => setTimeout(done, ms))
/** @param {string} page */
const find = (page) =>
  BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith(page))
/** @param {string} page @param {string} name */
async function picture(page, name) {
  const image = await find(page)?.webContents.capturePage()
  if (image) fs.writeFileSync(path.join(pictures, `${name}.png`), image.toPNG())
}

// Not at the top level: Electron is only ready after this file has finished loading.
async function tryIt() {
  await app.whenReady()
  while (!find('subtitles.html')) await wait(100)
  const subtitles = /** @type {BrowserWindow} */ (find('subtitles.html')).webContents
  subtitles.on('console-message', ({ message }) => console.log('page:', message))
  /** @param {string} code */
  const run = (code) => subtitles.executeJavaScript(code, true)
  while (
    !(await run(`!document.getElementById('go')?.disabled && !!window.turnOn`).catch(() => false))
  )
    await wait(200)

  const sound = fs.readFileSync(wav).toString('base64')
  await run(`navigator.mediaDevices.getDisplayMedia = async () => {
  const context = new AudioContext(), out = context.createMediaStreamDestination(), source = context.createBufferSource()
  source.buffer = await context.decodeAudioData(Uint8Array.from(atob('${sound}'), (c) => c.charCodeAt(0)).buffer)
  source.connect(out); source.start(); source.onended = () => (window.soundEnded = true); window.soundStart = performance.now()
  return new MediaStream(out.stream.getAudioTracks())
}; new MutationObserver((all) => { for (const m of all) for (const row of m.addedNodes) console.log(((performance.now() - window.soundStart) / 1000).toFixed(1) + 's ' + [...row.children].map((c) => c.textContent).join(' | ')) }).observe(document.getElementById('lines'), { childList: true }); 0`)
  await picture('subtitles.html', '1-ready')
  await run('window.turnOn()')
  await wait(9000)
  await picture('subtitles.html', '2-listening')
  while (!(await run('!!window.soundEnded'))) await wait(300)
  await wait(3500)
  await picture('subtitles.html', '3-end')
  await run('window.turnOff()')
  await run(`document.getElementById('openMain').click()`)
  while (!find('main.html')) await wait(100)
  await wait(1200)
  await picture('main.html', '4-transcript')
  const main = /** @type {BrowserWindow} */ (find('main.html')).webContents
  main.on('console-message', ({ message }) => console.log('main page:', message))
  const press = (/** @type {string} */ id) =>
    main.executeJavaScript(`document.getElementById('${id}').click()`)
  await press('tab-about')
  await wait(400)
  await picture('main.html', '5-about')
  await main.executeJavaScript(
    `document.getElementById('app-language').value = 'my'; document.getElementById('app-language').onchange()`,
  )
  await press('tab-models')
  await wait(500)
  await picture('main.html', '6-models-burmese')
  await picture('subtitles.html', '7-burmese')
  app.exit()
}
void tryIt().catch((error) => {
  console.error(error)
  app.exit(1)
})
