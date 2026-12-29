// Cuts a stream of 20 ms frames (320 samples, 16 kHz) into stretches of speech.
// onQuiet fires once when nobody has spoken for a while after a segment: the sentence is over.
const FRAME = 320, START_VOICED = 6, PRE_ROLL = 10, END_SILENCE = 35, MIN_VOICED = 15, MAX = 700, QUIET = 50, CUT_WINDOW = 100, KEEP_TAIL = 10
class Segmenter {
  constructor(onSegment, onQuiet = () => {}) { this.onSegment = onSegment; this.onQuiet = onQuiet; this.idle = Infinity; this.noise = 0.003; this.before = []; this.reset() }
  reset() { this.frames = []; this.levels = []; this.voiced = 0; this.silence = 0; this.run = 0; this.active = false }
  push(frame) {
    let sum = 0; for (const v of frame) sum += v * v
    const level = Math.sqrt(sum / frame.length)
    // The noise estimate drops quickly and climbs slowly, so speech does not raise it much.
    this.noise = Math.min(0.02, Math.max(0.0005, level < this.noise ? this.noise * 0.9 + level * 0.1 : this.noise * 1.002))
    const isVoice = level > Math.max(0.004, this.noise * (this.active ? 2 : 3))
    if (!this.active) {
      if (++this.idle === QUIET) this.onQuiet()
      this.before.push([frame, level]); if (this.before.length > PRE_ROLL + START_VOICED) this.before.shift()
      this.run = isVoice ? this.run + 1 : 0
      if (this.run >= START_VOICED) {
        this.active = true; this.frames = this.before.map((b) => b[0]); this.levels = this.before.map((b) => b[1])
        this.voiced = this.run; this.silence = 0; this.before = []
      }
      return
    }
    this.frames.push(frame); this.levels.push(level)
    if (isVoice) { this.voiced++; this.silence = 0 } else this.silence++
    if (this.silence >= END_SILENCE) {
      if (this.voiced >= MIN_VOICED) this.emit(this.frames.slice(0, this.frames.length - END_SILENCE + KEEP_TAIL), 'pause')
      this.reset()
    } else if (this.frames.length >= MAX) {
      let cut = MAX - CUT_WINDOW
      for (let i = cut; i < MAX; i++) if (this.levels[i] < this.levels[cut]) cut = i
      const rest = this.frames.slice(cut), restLevels = this.levels.slice(cut)
      this.emit(this.frames.slice(0, cut), 'too long')
      this.frames = rest; this.levels = restLevels; this.voiced = rest.length; this.silence = 0
    }
  }
  /** The sound of the segment that is still being spoken. */
  snapshot() { return this.pcm(this.frames) }
  pcm(frames) {
    const pcm = new Int16Array(frames.length * FRAME)
    frames.forEach((f, i) => { for (let j = 0; j < FRAME; j++) pcm[i * FRAME + j] = Math.max(-1, Math.min(1, f[j])) * 32767 })
    return pcm
  }
  emit(frames, reason) {
    this.idle = 0
    this.onSegment({ pcm: this.pcm(frames), reason, seconds: +(frames.length * 0.02).toFixed(2) })
  }
}
if (typeof module !== 'undefined') module.exports = { Segmenter, FRAME }
