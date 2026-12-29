// Developer check: plays a WAV through the page in real time instead of the computer's sound, saves two pictures, quits.
// LIVE_DEMO_WAV=in.wav LIVE_DEMO_SHOTS=folder "Live Demo.app/Contents/MacOS/Electron"
const { app } = require('electron')
const fs = require('node:fs')
module.exports = async (win, queue) => {
  const js = (code) => win.webContents.executeJavaScript(code)
  const shot = async (name) => fs.writeFileSync(`${process.env.LIVE_DEMO_SHOTS}/${name}.png`, (await win.webContents.capturePage()).toPNG())
  await js('demo.ready().then(() => demo.begin("' + (process.env.LIVE_DEMO_LANG || 'ja') + '"))')
  const b = fs.readFileSync(process.env.LIVE_DEMO_WAV).toString('base64')
  fs.appendFileSync(app.getPath('temp') + '/live-demo-selftest.jsonl', JSON.stringify({ at: Date.now(), soundStarts: true }) + '\n')
  js(`(async () => {
    const raw = Uint8Array.from(atob('${b}'), (c) => c.charCodeAt(0)), pcm = new Int16Array(raw.buffer, 44, (raw.length - 44) >> 1)
    const s = listen(), t0 = performance.now()
    for (let i = 0; i + 320 <= pcm.length + 40000; i += 320) {
      s.push(Float32Array.from({ length: 320 }, (_, j) => (pcm[i + j] || 0) / 32768))
      const ahead = (i / 16) - (performance.now() - t0); if (ahead > 20) await new Promise((r) => setTimeout(r, ahead))
    }
  })()`).then(async () => { await queue(); await new Promise((r) => setTimeout(r, 800)); await shot('end'); app.quit() })
  setTimeout(() => shot('middle'), 8500)
}
