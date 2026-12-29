// Starts both engines and turns one stretch of speech into { original, burmese }. No audio touches the disk.
const { spawn } = require('node:child_process')
const crypto = require('node:crypto')
const net = require('node:net')
const CODES = { ja: 'jpn_Jpan', en: 'eng_Latn' }

const INVENTED = /^(ご視聴ありがとうございま(した|す)|(thanks|thank you) for watching)[。.!！]*$/i

const freePort = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)) }) })
function wav(pcm) {
  const h = Buffer.alloc(44), n = pcm.byteLength
  h.write('RIFF', 0); h.writeUInt32LE(36 + n, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22)
  h.writeUInt32LE(16000, 24); h.writeUInt32LE(32000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(n, 40)
  return Buffer.concat([h, Buffer.from(pcm.buffer, pcm.byteOffset, n)])
}

class Engines {
  constructor(paths) { this.paths = paths; this.translators = {}; this.children = [] }
  async start() {
    const port = await freePort(), secret = '/' + crypto.randomBytes(16).toString('hex')
    this.url = `http://127.0.0.1:${port}${secret}`
    this.whisper = this.run(this.paths.whisper, ['-m', this.paths.whisperModel, '--host', '127.0.0.1', '--port', String(port), '--request-path', secret, '-sns', '-bs', '1', '-ac', '768'])
    this.whisper.stdout.resume(); this.whisper.stderr.resume()
    for (let i = 0; i < 120; i++) {
      if (this.whisper.exitCode !== null) throw new Error('whisper-server stopped')
      if (await fetch(this.url + '/').then(() => true, () => false)) return
      await new Promise((r) => setTimeout(r, 250))
    }
    throw new Error('whisper-server did not start')
  }
  run(file, args) { const p = spawn(file, args); this.children.push(p); return p }
  async transcribe(pcm, language) {
    if (!CODES[language]) throw new Error('unsupported language') // an unknown code crashes whisper-server
    const form = new FormData()
    form.set('file', new Blob([wav(pcm)]), 'a.wav'); form.set('language', language); form.set('temperature', '0'); form.set('response_format', 'json')
    const res = await fetch(this.url + '/inference', { method: 'POST', body: form })
    if (!res.ok) throw new Error('whisper-server: ' + res.status)
    return (await res.json()).text.split('\n').map((s) => s.trim()).filter(Boolean).join(language === 'ja' ? '' : ' ')
  }
  translate(text, language) {
    const t = (this.translators[language] ??= this.startTranslator(language))
    return new Promise((ok) => { t.waiting.push(ok); t.process.stdin.write(text.replace(/\s+/g, ' ') + '\n') })
  }
  startTranslator(language) {
    const process = this.run(this.paths.translator, ['-m', this.paths.translatorModel, '-s', CODES[language], '-t', 'mya_Mymr', '--output-nul'])
    const t = { process, waiting: [] }; let buffer = Buffer.alloc(0)
    process.stderr.resume()
    process.stdout.on('data', (d) => {
      buffer = Buffer.concat([buffer, d])
      for (let i; (i = buffer.indexOf(0)) >= 0; buffer = buffer.subarray(i + 1)) t.waiting.shift()?.(buffer.subarray(0, i).toString('utf8').trim())
    })
    return t
  }
  /** Speech to text. Returns null for noise and for phrases Whisper invents out of short sounds. */
  async listen(pcm, language) {
    const text = await this.transcribe(pcm, language)
    if (!/\p{L}/u.test(text)) return null // noise comes back as "."
    if (pcm.length < 16000 * 1.5 && INVENTED.test(text)) return null
    return text
  }
  stop() { for (const p of this.children) p.kill() }
}
module.exports = { Engines }
