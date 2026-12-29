/** The bars beside the words, one for each group of tones, from deep to high. As many as in our logo. */
export const BARS = 8
/** Where the sound of a voice is, in Hz. */
const FROM = 90
const TO = 5500

/**
 * How loud each group of tones is, from 0 to 1. The groups grow with the pitch, the way ears work.
 * @param {Uint8Array} tones From an AnalyserNode: equal steps from 0 Hz up. @param {number} step In Hz.
 */
export function toBars(tones, step) {
  const edge = (/** @type {number} */ i) => Math.round((FROM * (TO / FROM) ** (i / BARS)) / step)
  return Array.from({ length: BARS }, (_, i) => {
    const group = tones.subarray(edge(i), Math.max(edge(i) + 1, edge(i + 1)))
    const loudness = group.reduce((sum, v) => sum + v, 0) / group.length / 255
    return Math.min(1, loudness * (1 + i * 0.06)) // high tones are weaker in every voice
  })
}
