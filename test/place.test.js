import assert from 'node:assert/strict'
import test from 'node:test'
import { placeFor, whole } from '../src/core/place.js'

const area = { x: 0, y: 25, width: 1440, height: 875 }

test('a window position is never -0, which crashed the app while dragging', () => {
  for (const n of [-0.5, -0.3, -0, 0, 0.4]) assert.ok(Object.is(whole(n), 0), String(n))
  const { x } = placeFor({ x: 300, y: 600, width: 560, height: 80 }, area, 300.3)
  assert.ok(Object.is(x, 0))
})
test('the plate stays on the screen and grows away from the nearest edge', () => {
  const size = { width: 560, height: 80 }
  assert.deepEqual(placeFor({ x: -500, y: 40, ...size }, area, 340), {
    x: -332,
    y: 25,
    anchor: 'top',
  })
  assert.deepEqual(placeFor({ x: 2000, y: 2000, ...size }, area, 340), { x: 532, y: 360, anchor: 'bottom' }) // prettier-ignore
})
