/** @import { LanguageCode, TargetCode } from '../shared/languages.js' */
/** @import { ModelKind, Transcriber, Translator } from '../shared/types.js' */
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import net from 'node:net'
import path from 'node:path'
import { LANGUAGES, TARGETS, isLanguage, joinerOf } from '../shared/languages.js'

const TIMEOUT = 15_000
const CHAT_TIMEOUT = 40_000
const PROMPT =
  'Translate this {source} speech into {target}. Answer with the {target} translation only, without notes.\n\n{text}'
const english = new Intl.DisplayNames(['en'], { type: 'language' })
const nameOf = (/** @type {string} */ code) => english.of(code) ?? code

/** @param {number} ms */
const wait = (ms) => new Promise((done) => setTimeout(done, ms))

/** Tries once more after a failure. The engine starts again by itself. @template T @param {() => Promise<T>} job */
const twice = (job) => job().catch(job)

/** @returns {Promise<number>} */
const freePort = () =>
  new Promise((done, fail) => {
    const server = net.createServer().on('error', fail)
    server.listen(0, '127.0.0.1', () => {
      const { port } = /** @type {net.AddressInfo} */ (server.address())
      server.close(() => done(port))
    })
  })

/** @param {Int16Array} pcm 16 kHz, mono */
export function toWav(pcm) {
  const head = Buffer.alloc(44)
  head.write('RIFF', 0)
  head.writeUInt32LE(36 + pcm.byteLength, 4)
  head.write('WAVEfmt ', 8)
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(1, 22)
  head.writeUInt32LE(16000, 24)
  head.writeUInt32LE(32000, 28)
  head.writeUInt16LE(2, 32)
  head.writeUInt16LE(16, 34)
  head.write('data', 36)
  head.writeUInt32LE(pcm.byteLength, 40)
  return Buffer.concat([head, Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength)])
}

/** A program that stays loaded and answers on this computer only, behind a secret path. */
class LocalServer {
  /** @param {{ program: string, args: (port: string, secret: string) => string[], ready: string }} options */
  constructor({ program, args, ready }) {
    this.program = program
    this.args = args
    this.ready = ready
    /** @type {Promise<string> | null} */
    this.url = null
    /** @type {import('node:child_process').ChildProcess | null} */
    this.process = null
  }

  /** Starts the program if it is not running. Resolves with its address. */
  start() {
    this.url ??= this.#launch().catch((error) => {
      this.stop()
      throw error
    })
    return this.url
  }

  async #launch() {
    const port = await freePort()
    // The server answers any website that finds it, so its path is a secret.
    const secret = `/${crypto.randomBytes(16).toString('hex')}`
    const child = spawn(this.program, this.args(String(port), secret), { stdio: 'ignore' })
    this.process = child
    let failure = ''
    child.on('error', (error) => (failure = error.message))
    child.on('exit', (code, signal) => {
      failure ||= `${path.basename(this.program)} stopped (${signal ?? code})`
      if (this.process === child) this.url = this.process = null
    })
    const url = `http://127.0.0.1:${port}${secret}`
    for (let i = 0; i < 480; i++) {
      if (failure) throw new Error(failure)
      const answer = await fetch(url + this.ready).catch(() => null)
      if (answer && answer.status !== 503) return url // 503 means the model is still loading
      await wait(250)
    }
    throw new Error(`${path.basename(this.program)} did not start`)
  }

  /** @param {string} route @param {RequestInit} request @param {number} timeout @returns {Promise<any>} */
  async post(route, request, timeout) {
    const url = await this.start()
    try {
      const signal = AbortSignal.timeout(timeout)
      const response = await fetch(url + route, { method: 'POST', signal, ...request })
      if (!response.ok) throw new Error(`the engine answered ${response.status}`)
      return await response.json()
    } catch (error) {
      this.stop() // it may hang or be half dead
      throw error
    }
  }

  stop() {
    const child = this.process
    this.url = this.process = null
    child?.kill()
  }
}

/** Speech to text through whisper-server. @implements {Transcriber} */
export class SpeechEngine {
  /** @param {{ program: string, model: string }} options */
  constructor({ program, model }) {
    this.model = model
    // -bs 1 and -ac 768 halve the time. See docs/architecture.md, "Speech to text".
    const args = (/** @type {string} */ port, /** @type {string} */ secret) =>
      `-m|${model}|--host|127.0.0.1|--port|${port}|--request-path|${secret}|-sns|-bs|1|-ac|768`.split(
        '|',
      )
    this.server = new LocalServer({ program, args, ready: '/' })
  }

  start() {
    return this.server.start()
  }

  /** @param {Int16Array} pcm @param {LanguageCode} language */
  transcribe(pcm, language) {
    if (!isLanguage(language)) throw new Error('unknown language') // it would crash the server
    return twice(async () => {
      const body = new FormData()
      body.set('file', new Blob([toWav(pcm)]), 'speech.wav')
      body.set('language', language)
      body.set('temperature', '0')
      body.set('response_format', 'json')
      const { text } = await this.server.post('/inference', { body }, TIMEOUT)
      const rows = String(text)
        .split('\n')
        .map((s) => s.trim())
      return rows.filter(Boolean).join(joinerOf(language))
    })
  }

  stop() {
    this.server.stop()
  }
}

/**
 * Translation with any model that llama-server can run. Slower than VoxNexus, but people can choose
 * their own.
 * @implements {Translator}
 */
export class ChatTranslationEngine {
  /** @param {{ program: string, model: string, kind: ModelKind, prompt?: string }} options */
  constructor({ program, model, kind, prompt = PROMPT }) {
    this.kind = kind
    this.prompt = prompt
    // One request at a time, and room for a long sentence and its translation.
    const args = (/** @type {string} */ port, /** @type {string} */ secret) => [
      ...['-m', model, '--host', '127.0.0.1', '--port', port, '--api-prefix', secret],
      ...['-c', '4096', '-np', '1', '--reasoning', 'off', '--no-ui', '--offline'],
    ]
    this.server = new LocalServer({ program, args, ready: '/health' })
  }

  /** @param {string} text @param {LanguageCode} from @param {TargetCode} to */
  translate(text, from, to) {
    const isSpecialist = this.kind === 'translategemma'
    /** @type {Record<string, string>} */
    const words = { source: nameOf(from), target: nameOf(to), text }
    const content = isSpecialist
      ? text
      : this.prompt.replace(/\{(source|target|text)\}/g, (_all, key) => words[key])
    const body = JSON.stringify({
      messages: [{ role: 'user', content }],
      temperature: 0,
      max_tokens: 600,
      ...(isSpecialist && {
        chat_template_kwargs: { source_lang_code: from, target_lang_code: to },
      }),
    })
    const headers = { 'Content-Type': 'application/json' }
    return twice(async () => {
      const answer = await this.server.post('/v1/chat/completions', { body, headers }, CHAT_TIMEOUT)
      const translation = cleanAnswer(answer.choices?.[0]?.message?.content ?? '')
      if (!translation) throw new Error('empty translation')
      return translation
    })
  }

  stop() {
    this.server.stop()
  }
}

/** Chat models like to add thoughts and quotation marks. @param {string} answer */
export function cleanAnswer(answer) {
  const text = answer.replace(/<think>[\s\S]*?(<\/think>|$)/g, '')
  const line = text.replace(/\s+/g, ' ').trim()
  return /^["“「].*["”」]$/.test(line) ? line.slice(1, -1).trim() : line
}

/** A program that stays loaded. It reads requests from its input and ends each answer with a zero. */
class Pipe {
  /** @param {string} program @param {string[]} args */
  constructor(program, args) {
    this.program = program
    this.args = args
    /** @type {import('node:child_process').ChildProcessWithoutNullStreams | null} */
    this.child = null
    /** @type {{ done: (text: string) => void, fail: (error: Error) => void }[]} */
    this.waiting = []
  }

  #start() {
    if (this.child) return this.child
    const child = spawn(this.program, this.args)
    this.child = child
    let buffer = Buffer.alloc(0)
    child.stdout.on('data', (data) => {
      buffer = Buffer.concat([buffer, data])
      for (let end; (end = buffer.indexOf(0)) >= 0; buffer = buffer.subarray(end + 1)) {
        this.waiting.shift()?.done(buffer.toString('utf8', 0, end).trim())
      }
    })
    child.stderr.resume()
    child.stdin.on('error', () => {}) // reported by 'exit' or 'error'
    child.on('error', (error) => this.#ended(child, error))
    child.on('exit', () => this.#ended(child, new Error(`${path.basename(this.program)} stopped`)))
    return child
  }

  /** @param {object} child @param {Error} error */
  #ended(child, error) {
    if (this.child !== child) return
    this.child = null
    for (const job of this.waiting.splice(0)) job.fail(error)
  }

  /** @param {string | Buffer} request @returns {Promise<string>} */
  async ask(request) {
    const child = this.#start()
    /** @type {Promise<string>} */
    const answer = new Promise((done, fail) => this.waiting.push({ done, fail }))
    const timer = setTimeout(() => this.stop(), TIMEOUT)
    child.stdin.write(request)
    return answer.finally(() => clearTimeout(timer))
  }

  stop() {
    const { child } = this
    if (!child) return
    this.#ended(child, new Error(`${path.basename(this.program)} was stopped`))
    child.kill()
  }
}

/** Speech to text through our own conformer-cli, for models that know one language well. @implements {Transcriber} */
export class ConformerEngine {
  /** @param {{ program: string, model: string }} options */
  constructor({ program, model }) {
    this.model = model
    this.pipe = new Pipe(program, ['-m', model])
  }

  /** Loads the model, so the first words do not wait for it. */
  async start() {
    await this.transcribe(new Int16Array(16000))
  }

  /** @param {Int16Array} pcm */
  transcribe(pcm) {
    const count = Buffer.alloc(4)
    count.writeUInt32LE(pcm.length)
    const sound = Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength)
    return twice(() => this.pipe.ask(Buffer.concat([count, sound])))
  }

  stop() {
    this.pipe.stop()
  }
}

/** Translation through voxnexus-mt-cli. Its two languages are fixed when it starts. @implements {Translator} */
export class TranslationEngine {
  /** @param {{ program: string, model: string }} options */
  constructor({ program, model }) {
    this.program = program
    this.model = model
    this.languages = ''
    /** @type {Pipe | null} */
    this.pipe = null
  }

  /** @param {string} text @param {LanguageCode} from @param {TargetCode} to */
  translate(text, from, to) {
    return twice(async () => {
      const languages = `${from} ${to}`
      if (!this.pipe || this.languages !== languages) {
        this.stop()
        const args = ['-m', this.model, '-s', LANGUAGES[from], '-t', TARGETS[to], '--output-nul']
        this.pipe = new Pipe(this.program, args)
        this.languages = languages
      }
      const translation = await this.pipe.ask(`${text.replace(/\s+/g, ' ')}\n`)
      if (!translation) throw new Error('empty translation')
      return translation
    })
  }

  stop() {
    this.pipe?.stop()
  }
}
