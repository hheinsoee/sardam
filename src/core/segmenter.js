/** @import { Segment } from '../shared/types.js' */

// Cuts a stream of 20 ms frames (320 samples, 16 kHz) into stretches of speech.
// The numbers are explained in docs/architecture.md, "Finding sentences".
export const FRAME = 320
const START_VOICED = 6
const PRE_ROLL = 10
/** A short segment waits for a real pause. A long one ends at the first small pause, so nobody waits long. */
const END_SILENCE = [
  { upTo: 150, silence: 35 },
  { upTo: 300, silence: 22 },
  { upTo: Infinity, silence: 14 },
]
const MIN_VOICED = 15
const MAX = 700
const QUIET = 85
const CUT_WINDOW = 100
const KEEP_TAIL = 10
/** Music under the voice hides pauses. Sound this much softer than the speaker counts as a pause too. */
const SOFT = 0.2

export class Segmenter {
  /**
   * @param {(segment: Segment) => void} onSegment
   * @param {() => void} [onQuiet] Called once when nobody has spoken for a while: the sentence is over.
   */
  constructor(onSegment, onQuiet = () => {}) {
    this.onSegment = onSegment
    this.onQuiet = onQuiet
    this.idle = Infinity
    this.noise = 0.003
    /** @type {{ frame: Float32Array, level: number }[]} */
    this.before = []
    /** @type {Float32Array[]} */
    this.frames = []
    /** @type {number[]} */
    this.levels = []
    this.voiced = 0
    this.silence = 0
    this.run = 0
    /** How loud the speaker is: follows the loudest frames and forgets them within seconds. */
    this.loud = 0
    this.active = false
  }

  /** Stop was pressed: whatever is being spoken is finished now. */
  finish() {
    if (this.active && this.voiced >= MIN_VOICED) this.#emit(this.frames, 'pause')
    this.reset()
  }

  reset() {
    this.frames = []
    this.levels = []
    this.voiced = 0
    this.silence = 0
    this.run = 0
    this.loud = 0
    this.active = false
  }

  /** @param {Float32Array} frame */
  push(frame) {
    let sum = 0
    for (const v of frame) sum += v * v
    const level = Math.sqrt(sum / frame.length)
    // The noise estimate drops quickly and climbs slowly, so speech does not raise it much.
    const next = level < this.noise ? this.noise * 0.9 + level * 0.1 : this.noise * 1.002
    this.noise = Math.min(0.02, Math.max(0.0005, next))
    if (this.active) {
      this.loud = Math.max(level, this.loud * 0.995)
      this.#continue(frame, level, level > Math.max(0.004, this.noise * 2, this.loud * SOFT))
    } else this.#wait(frame, level, level > Math.max(0.004, this.noise * 3))
  }

  /** @param {Float32Array} frame @param {number} level @param {boolean} isVoice */
  #wait(frame, level, isVoice) {
    if (++this.idle === QUIET) this.onQuiet()
    this.before.push({ frame, level })
    if (this.before.length > PRE_ROLL + START_VOICED) this.before.shift()
    this.run = isVoice ? this.run + 1 : 0
    if (this.run < START_VOICED) return
    this.active = true
    this.frames = this.before.map((b) => b.frame)
    this.levels = this.before.map((b) => b.level)
    this.voiced = this.run
    this.silence = 0
    this.before = []
  }

  /** @param {Float32Array} frame @param {number} level @param {boolean} isVoice */
  #continue(frame, level, isVoice) {
    this.frames.push(frame)
    this.levels.push(level)
    if (isVoice) {
      this.voiced++
      this.silence = 0
    } else this.silence++

    const needed = END_SILENCE.find(({ upTo }) => this.frames.length < upTo)?.silence ?? 0
    if (this.silence >= needed) {
      const end = this.frames.length - Math.max(0, this.silence - KEEP_TAIL)
      const after = this.frames
        .slice(end)
        .map((f, i) => ({ frame: f, level: this.levels[end + i] }))
      if (this.voiced >= MIN_VOICED) this.#emit(this.frames.slice(0, end), 'pause')
      this.reset()
      this.before = after.slice(-PRE_ROLL) // a soft voice may have begun already
    } else if (this.frames.length >= MAX) {
      let cut = MAX - CUT_WINDOW
      for (let i = cut; i < MAX; i++) if (this.levels[i] < this.levels[cut]) cut = i
      const rest = this.frames.slice(cut)
      const restLevels = this.levels.slice(cut)
      this.#emit(this.frames.slice(0, cut), 'too long')
      this.frames = rest
      this.levels = restLevels
      this.voiced = rest.length
      this.silence = 0
    }
  }

  /** The sound of the segment that is still being spoken. */
  snapshot() {
    return toPcm(this.frames)
  }

  /** @param {Float32Array[]} frames @param {Segment['reason']} reason */
  #emit(frames, reason) {
    this.idle = this.silence // QUIET counts from the last word
    this.onSegment({ pcm: toPcm(frames), reason })
  }
}

/** @param {Float32Array[]} frames */
function toPcm(frames) {
  const pcm = new Int16Array(frames.length * FRAME)
  frames.forEach((frame, i) => {
    for (let j = 0; j < FRAME; j++) {
      pcm[i * FRAME + j] = Math.max(-1, Math.min(1, frame[j])) * 32767
    }
  })
  return pcm
}
