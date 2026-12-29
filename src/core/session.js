/** @import { LanguageCode, TargetCode } from '../shared/languages.js' */
/** @import { Line, Segment, Transcriber, Translator } from '../shared/types.js' */
import { needsTranslation } from '../shared/languages.js'
import { cleanText } from './clean-text.js'
import { LiveText } from './live-text.js'

/**
 * @typedef {{ type: 'line', line: Line }
 *   | { type: 'held', text: string }
 *   | { type: 'behind', behind: boolean }
 *   | { type: 'error', message: string }} SessionEvent
 */

/** This many finished segments waiting means the computer cannot keep up. */
const BEHIND = 3

/** Turns segments of sound into translated lines, in order. One failure never stops the next job. */
export class Session {
  /** @param {{ transcriber: Transcriber, translator: Translator | null, emit: (event: SessionEvent) => void }} parts */
  constructor({ transcriber, translator, emit }) {
    this.transcriber = transcriber
    this.translator = translator
    this.emit = emit
    this.queue = Promise.resolve()
    /** @type {LanguageCode} */
    this.language = 'en'
    /** null shows captions without a translation. @type {TargetCode | null} */
    this.target = null
    this.live = new LiveText(this.language)
    this.nextId = 1
    this.waiting = 0
    this.isBehind = false
    /** The newest copy of the sound still being spoken, when it has not been recognised yet. @type {{ pcm: Int16Array | null } | null} */
    this.partialJob = null
  }

  /** @param {() => Promise<void>} job */
  #enqueue(job) {
    this.queue = this.queue.then(job).catch((error) => {
      this.emit({ type: 'error', message: error instanceof Error ? error.message : String(error) })
    })
    return this.queue
  }

  /**
   * Starts listening to somebody new.
   * @param {LanguageCode} language @param {TargetCode | 'none'} target
   */
  begin(language, target) {
    this.quiet()
    this.change(language, target)
    return this.#enqueue(async () => {
      this.live = new LiveText(language)
    })
  }

  /**
   * Changes the languages or the translator while listening. No sound is lost, and with the same
   * spoken language no line is repeated.
   * @param {LanguageCode} language @param {TargetCode | 'none'} target @param {Translator | null} [translator]
   */
  change(language, target, translator) {
    return this.#enqueue(async () => {
      if (language !== this.language) {
        await this.#translate(this.live.quiet())
        this.live = new LiveText(language)
      }
      this.language = language
      this.target = needsTranslation(language, target) ? target : null
      if (translator) this.translator = translator
    })
  }

  /**
   * While someone speaks, the sound so far arrives again and again. If we fall behind, only the
   * newest copy is recognised.
   * @param {Int16Array} pcm
   */
  partial(pcm) {
    if (this.partialJob) {
      this.partialJob.pcm = pcm
      return
    }
    /** @type {{ pcm: Int16Array | null }} */
    const job = { pcm }
    this.partialJob = job
    this.#enqueue(async () => {
      if (this.partialJob === job) this.partialJob = null
      if (!job.pcm) return
      const text = await this.#listen(job.pcm)
      if (text) await this.#translate(this.live.speaking(text))
    })
  }

  /** @param {Segment} segment */
  speech({ pcm, reason }) {
    if (this.partialJob) {
      this.partialJob.pcm = null // the finished sound replaces the copy that is still waiting
      this.partialJob = null
    }
    this.#count(1)
    this.#enqueue(async () => {
      try {
        const text = await this.#listen(pcm)
        await this.#translate(this.live.paused(text ?? '', reason === 'too long'))
      } finally {
        this.#count(-1)
      }
    })
  }

  /** Nobody has spoken for a while. */
  quiet() {
    return this.#enqueue(() => this.#translate(this.live.quiet()))
  }

  /** @param {Int16Array} pcm */
  async #listen(pcm) {
    return cleanText(await this.transcriber.transcribe(pcm, this.language), pcm.length)
  }

  /** @param {string[]} parts */
  async #translate(parts) {
    const { language, target } = this
    for (const original of parts) {
      const translation = target
        ? ((await this.translator?.translate(original, language, target).catch(() => null)) ?? null)
        : null
      const line = { id: this.nextId++, at: Date.now(), language, original, target, translation }
      this.emit({ type: 'line', line })
    }
    this.emit({ type: 'held', text: this.live.preview })
  }

  /** @param {1 | -1} change */
  #count(change) {
    this.waiting += change
    const behind = this.waiting >= BEHIND
    if (behind !== this.isBehind) this.emit({ type: 'behind', behind: (this.isBehind = behind) })
  }
}
