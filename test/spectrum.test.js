import assert from 'node:assert/strict'
import test from 'node:test'
import { BARS, toBars } from '../src/core/spectrum.js'

const STEP = 16000 / 512
/** @param {number} hz */
const tone = (hz) => {
  const tones = new Uint8Array(256)
  tones[Math.round(hz / STEP)] = 255
  return toBars(tones, STEP)
}

test('the bars go from deep to high, and stay between 0 and 1', () => {
  assert.deepEqual(toBars(new Uint8Array(256), STEP), Array(BARS).fill(0))
  assert.deepEqual(toBars(new Uint8Array(256).fill(255), STEP), Array(BARS).fill(1))
  const highest = [100, 200, 500, 1000, 3000, 5000].map((hz) => {
    const bars = tone(hz)
    return bars.indexOf(Math.max(...bars))
  })
  assert.deepEqual(
    highest,
    [...highest].sort((a, b) => a - b),
  )
  assert.equal(highest[0], 0)
  assert.equal(highest.at(-1), BARS - 1)
  assert.ok(Math.max(...tone(7800)) === 0) // hiss above a voice
})
