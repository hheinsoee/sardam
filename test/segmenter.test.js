import assert from 'node:assert/strict'
import test from 'node:test'
import { FRAME, Segmenter } from '../src/core/segmenter.js'

/** Feeds [seconds, loudness] pairs of generated sound. @param {[seconds: number, loudness: number][]} plan */
function run(plan) {
  /** @type {{ seconds: number, reason: string, first: number }[]} */
  const segments = []
  let quiets = 0
  const segmenter = new Segmenter(
    ({ pcm, reason }) =>
      segments.push({
        seconds: pcm.length / 16000,
        reason,
        first: pcm.findIndex((v) => Math.abs(v) > 3000) / 16000,
      }),
    () => quiets++,
  )
  let n = 0
  for (const [seconds, loudness] of plan) {
    for (let i = 0; i < seconds * 50; i++) {
      const frame = Float32Array.from(
        { length: FRAME },
        () => Math.sin(n++ * 0.17) * loudness + (Math.random() - 0.5) * 0.001,
      )
      segmenter.push(frame)
    }
  }
  return { segments, quiets, segmenter }
}

test('silence and steady noise give nothing', () => {
  assert.equal(run([[5, 0]]).segments.length, 0)
  assert.equal(run([[1, 0], [10, 0.003]]).segments.length, 0) // prettier-ignore
})
test('a click is ignored', () => {
  assert.equal(run([[1, 0], [0.06, 0.5], [2, 0]]).segments.length, 0) // prettier-ignore
})
test('two sentences with a pause give two segments, and the first word is not clipped', () => {
  const { segments, quiets } = run([[1, 0], [2, 0.3], [1, 0], [2, 0.3], [3, 0]]) // prettier-ignore
  assert.deepEqual(
    segments.map((s) => s.reason),
    ['pause', 'pause'],
  )
  assert.ok(segments[0].first > 0.1, 'some silence is kept before the first word')
  assert.equal(quiets, 1, 'quiet is reported once, not in the short pause')
})
test('a small pause ends a long segment but not a short one', () => {
  assert.equal(run([[1, 0], [2, 0.3], [0.34, 0], [1, 0.3], [2, 0]]).segments.length, 1) // prettier-ignore
  assert.equal(run([[1, 0], [8, 0.3], [0.34, 0], [1, 0.3], [2, 0]]).segments.length, 2) // prettier-ignore
})
test('30 seconds without a pause are cut, and no sound is lost', () => {
  const { segments } = run([[1, 0], [30, 0.3], [2, 0]]) // prettier-ignore
  assert.ok(segments.every((s) => s.seconds <= 14))
  assert.equal(segments[0].reason, 'too long')
  const total = segments.reduce((sum, s) => sum + s.seconds, 0)
  assert.ok(total >= 30 && total < 31, `${total} s`)
})
test('stopping finishes the sentence that is being spoken', () => {
  const { segments, segmenter } = run([[1, 0], [2, 0.3]]) // prettier-ignore
  assert.equal(segments.length, 0)
  segmenter.finish()
  assert.equal(segments.length, 1)
})
