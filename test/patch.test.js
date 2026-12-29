import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { contents, makePatch } from '../scripts/patch.mjs'
import { replaceApp } from '../src/main/replace-app.js'
import { Updates } from '../src/main/updates.js'

const COMPUTER = 'darwin-arm64'
const skip = `${process.platform}-${process.arch}` !== COMPUTER
const hash = (/** @type {Uint8Array} */ data) =>
  crypto.createHash('sha256').update(data).digest('hex')

/** Three signed versions of a small app, the files between them, and an Updates for the first. */
function setUp() {
  const place = fs.mkdtempSync(path.join(os.tmpdir(), 'sardam-'))
  const make = (/** @type {number} */ n) => {
    const app = path.join(place, String(n), 'SarDam.app')
    const put = (/** @type {string} */ name, /** @type {string} */ text, mode = 0o644) => {
      fs.mkdirSync(path.dirname(path.join(app, name)), { recursive: true })
      fs.writeFileSync(path.join(app, name), text, { mode })
    }
    put('Contents/Info.plist', `<plist version="1.0"><dict><key>CFBundleExecutable</key><string>x</string><key>CFBundleIdentifier</key><string>test.x</string><key>CFBundleShortVersionString</key><string>1.0.${n}</string></dict></plist>`) // prettier-ignore
    put('Contents/MacOS/x', `#!/bin/sh\necho ${n}\n`, 0o755)
    put('Contents/Resources/same.txt', 'same')
    put('Contents/Resources/with space.txt', `${n}`)
    if (n > 1) put('Contents/Resources/new/deep/file.txt', 'new')
    fs.symlinkSync(n > 2 ? 'with space.txt' : 'same.txt', path.join(app, 'Contents/Resources/link'))
    execFileSync('/usr/bin/codesign', ['--sign', '-', app], { stdio: 'ignore' })
    return app
  }
  const apps = [make(1), make(2), make(3)]
  /** @type {Record<string, Buffer>} */
  const online = { 'v1.0.3/SarDam-mac-arm64.dmg': crypto.randomBytes(100_000) }
  const releases = [3, 2].map((n) => {
    const file = path.join(place, `${n}.tgz`)
    assert.ok(makePatch(apps[n - 2], apps[n - 1], file))
    const data = (online[`v1.0.${n}/SarDam-mac-arm64-from-1.0.${n - 1}.tgz`] = fs.readFileSync(file)) // prettier-ignore
    const patch = { from: `1.0.${n - 1}`, size: data.length, sha256: hash(data) }
    const installer = online['v1.0.3/SarDam-mac-arm64.dmg']
    return {
      version: `1.0.${n}`,
      date: '2027-01-01',
      changes: { en: ['Faster.'] },
      files: { [COMPUTER]: { size: installer.length, sha256: hash(installer), patch } },
    }
  })
  /** @type {string[]} */
  const asked = []
  const updates = new Updates({
    version: '1.0.1',
    folder: path.join(place, 'update'),
    app: apps[0],
    onChange: () => {},
    request: async (url) => {
      if (url.endsWith('/releases.json')) return Response.json({ releases })
      const name = url.split('/download/')[1]
      asked.push(name)
      return online[name]
        ? new Response(new Uint8Array(online[name]))
        : new Response('', { status: 404 })
    },
  })
  return { place, apps, online, asked, updates }
}

test('two small updates in a row make exactly the newest app', { skip }, async () => {
  const { place, apps, asked, updates } = setUp()
  // As after a download with a browser.
  execFileSync('/usr/bin/xattr', ['-wr', 'com.apple.quarantine', '0081;0;x;', apps[0]])
  assert.equal(await updates.check(), 'new')
  const size = updates.current?.size ?? 0
  assert.ok(size > 0 && size < 50_000)
  await updates.download()
  assert.equal(updates.current?.step, 'ready')
  assert.equal(updates.current?.received, size)
  assert.deepEqual(asked.map((name) => name.split('/')[0]), ['v1.0.2', 'v1.0.3']) // prettier-ignore
  assert.deepEqual(contents(updates.file), contents(apps[2]))
  assert.ok(!execFileSync('/usr/bin/xattr', ['-r', updates.file]).includes('quarantine'))

  const work = await replaceApp(updates.file, apps[0])
  assert.deepEqual(contents(apps[0]), contents(apps[2]))
  assert.deepEqual(fs.readdirSync(work), ['old.app'])
  await updates.clear()
  assert.ok(!fs.existsSync(path.join(place, 'update')))
})

test('the installer is used when the small update cannot be', { skip }, async (t) => {
  /** @param {(all: ReturnType<typeof setUp>) => void} spoil */
  const fallsBack = async (spoil) => {
    const all = setUp()
    spoil(all)
    const { updates, asked, online } = all
    await updates.check()
    await updates.download()
    const installer = online['v1.0.3/SarDam-mac-arm64.dmg']
    assert.equal(updates.current?.step, 'ready')
    assert.equal(updates.current?.size, installer.length)
    assert.equal(asked.at(-1), 'v1.0.3/SarDam-mac-arm64.dmg')
    assert.deepEqual(fs.readFileSync(updates.file), installer)
  }
  await t.test(
    'a file of the old app was changed',
    () =>
    fallsBack(({ apps }) => fs.writeFileSync(path.join(apps[0], 'Contents/Resources/same.txt'), 'x')), // prettier-ignore
  )
  await t.test('the small file is not online', () =>
    fallsBack(({ online }) => delete online['v1.0.2/SarDam-mac-arm64-from-1.0.1.tgz']),
  )
  await t.test('the small file is damaged', () =>
    fallsBack(({ online }) => {
      const data = online['v1.0.3/SarDam-mac-arm64-from-1.0.2.tgz']
      data[data.length - 9] ^= 1
    }),
  )
})

test('after a failed replacement the installer comes next', { skip }, async () => {
  const { updates, asked } = setUp()
  await updates.check()
  await updates.download()
  updates.installing()
  assert.ok(updates.useInstaller())
  assert.equal(updates.current?.step, 'new')
  await updates.download()
  assert.equal(asked.at(-1), 'v1.0.3/SarDam-mac-arm64.dmg')
  assert.equal(updates.current?.step, 'ready')
  assert.ok(!updates.useInstaller())
})

test('no small file when something was removed from the app', { skip }, () => {
  const { place, apps } = setUp()
  assert.ok(!makePatch(apps[2], apps[0], path.join(place, 'back.tgz')))
})
