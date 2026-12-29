import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { DownloadError, download } from '../src/main/download.js'

const data = crypto.randomBytes(300_000)
const sha256 = crypto.createHash('sha256').update(data).digest('hex')
/** @type {string[]} */
let ranges = []
/** 'cut' ends every answer after 100 kB. @type {'cut' | 'no ranges' | 'down' | 'fine'} */
let mood = 'fine'
const server = http.createServer((request, response) => {
  const { range = '' } = request.headers
  ranges.push(range)
  if (mood === 'down') return request.socket.destroy()
  const from = mood === 'no ranges' ? 0 : Number(range.match(/\d+/)?.[0] ?? 0)
  response.writeHead(from ? 206 : 200, { 'Content-Length': data.length - from })
  if (mood !== 'cut') return response.end(data.subarray(from))
  response.write(data.subarray(from, from + 100_000), () =>
    setTimeout(() => response.destroy(), 20),
  )
})
test.before(() => new Promise((done) => server.listen(0, '127.0.0.1', () => done(undefined))))
test.after(() => server.close())

function start(
  /** @type {typeof mood} */ next,
  hash = sha256,
  signal = new AbortController().signal,
) {
  mood = next
  ranges = []
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'download-')), 'model.bin')
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address())
  let received = 0
  const go = () =>
    download({
      url: `http://127.0.0.1:${port}/model.bin`,
      file,
      size: data.length,
      sha256: hash,
      signal,
      onProgress: (n) => (received = n),
      pause: 5,
    })
  return { file, go, received: () => received }
}

test('a connection that keeps dropping continues where it stopped', async () => {
  const { file, go, received } = start('cut')
  await go()
  assert.ok(fs.readFileSync(file).equals(data))
  assert.equal(received(), data.length)
  assert.equal(ranges[0], '')
  assert.ok(ranges.length >= 3 && ranges.slice(1).every((r) => /^bytes=[1-9]/.test(r)))
  assert.ok(!fs.existsSync(`${file}.part`))
})
test('a server without ranges starts again and the file is still right', async () => {
  const { file, go } = start('no ranges')
  fs.writeFileSync(`${file}.part`, data.subarray(0, 1000))
  await go()
  assert.ok(fs.readFileSync(file).equals(data))
})
test('no connection keeps what has arrived', async () => {
  const { file, go } = start('down')
  fs.writeFileSync(`${file}.part`, data.subarray(0, 1000))
  await assert.rejects(go(), (e) => e instanceof DownloadError && e.reason === 'no connection')
  assert.equal(fs.statSync(`${file}.part`).size, 1000)
})
test('a damaged file is never kept', async () => {
  const { file, go } = start('fine', 'f'.repeat(64))
  await assert.rejects(go(), (e) => e instanceof DownloadError && e.reason === 'damaged')
  assert.ok(!fs.existsSync(file) && !fs.existsSync(`${file}.part`))
})
test('stopping keeps the part for later', async () => {
  const stopper = new AbortController()
  const { file, go } = start('cut', sha256, stopper.signal)
  setTimeout(() => stopper.abort(), 10)
  await assert.rejects(go())
  assert.ok(!fs.existsSync(file))
})
