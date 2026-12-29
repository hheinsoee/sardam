import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import contributors from '../contributors.json' with { type: 'json' }
import own from '../package.json' with { type: 'json' }
import list from '../releases.json' with { type: 'json' }
import { MODELS } from '../src/core/models.js'
import { isNewer, isRelease, newerReleases, patchesFor } from '../src/core/releases.js'
import { loadList, saveList } from '../src/main/model-list.js'
import { fetchJson } from '../src/main/online.js'
import { replaceApp } from '../src/main/replace-app.js'
import { Updates } from '../src/main/updates.js'

const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sardam-'))
const files = { mac: { size: 5, sha256: 'a'.repeat(64) } }
const entry = { version: '1.2.0', date: '2027-01-01', changes: { en: ['Faster.'] }, files }

test('releases.json and contributors.json', () => {
  for (const release of list.releases) assert.ok(isRelease(release), release.version)
  const versions = list.releases.map((r) => r.version)
  assert.deepEqual(versions, [...versions].sort((a, b) => (isNewer(a, b) ? -1 : 1))) // prettier-ignore
  assert.equal(new Set(versions).size, versions.length)
  assert.ok(versions.includes(own.version), `say what changed in ${own.version}`)
  for (const { name, github } of contributors.people) {
    assert.ok(name)
    assert.match(github, /^[a-z\d](?:-?[a-z\d]){0,38}$/i, 'github: only the name, not the address')
  }
})

test('newer releases: numbers, order, other computers and nonsense', () => {
  assert.ok(isNewer('0.10.0', '0.9.9') && isNewer('1.0.0', '0.99.99'))
  assert.ok(!isNewer('0.1.2', '0.1.2') && !isNewer('0.1.1', '0.1.2'))
  const releases = [
    entry,
    { ...entry, version: '1.10.0' },
    { ...entry, version: '1.0.0' },
    { ...entry, version: '9.0.0', files: undefined }, // not online yet
    { ...entry, version: '9.0.1', files: { win: files.mac } },
    { ...entry, version: '9.0.2', changes: { en: [{}] } },
    { ...entry, version: '../../9.0.3' },
    null,
  ]
  const found = newerReleases({ releases }, '1.0.0', 'mac')
  assert.deepEqual(found.map((r) => r.version), ['1.10.0', '1.2.0']) // prettier-ignore
  for (const data of [null, 5, {}, { releases: 'x' }])
    assert.deepEqual(newerReleases(data, '0.0.1', 'mac'), [])
})

test('the small files must lead from this version to the newest one', () => {
  const release = (/** @type {string} */ version, /** @type {string} */ from, size = 10) => ({
    ...entry,
    version,
    files: { mac: { size: 1000, sha256: 'a'.repeat(64), patch: { from, size, sha256: 'b'.repeat(64) } } }, // prettier-ignore
  })
  const [third, second] = [release('1.2.0', '1.1.0'), release('1.1.0', '1.0.0')]
  const steps = (/** @type {any[]} */ releases, version = '1.0.0') =>
    patchesFor(releases, version, 'mac').map((p) => `${p.from}>${p.version}`)
  assert.ok(isRelease(third))
  assert.ok(!isRelease(release('1.2.0', '../1')) && !isRelease(release('1.2.0', '1.1.0', 0.5)))
  assert.deepEqual(steps([third, second]), ['1.0.0>1.1.0', '1.1.0>1.2.0'])
  assert.deepEqual(steps([third], '1.1.0'), ['1.1.0>1.2.0'])
  assert.deepEqual(steps([third, second], '0.9.0'), [])
  assert.deepEqual(steps([third, { ...entry, version: '1.1.0' }]), [])
  assert.deepEqual(steps([third, release('1.1.0', '1.0.0', 495)]), []) // not much smaller
  assert.deepEqual(steps([]), [])
})

test('reading a file from our repository tries again, then gives up', async () => {
  let calls = 0
  const flaky = async () => (++calls < 3 ? Promise.reject(new Error('cut')) : Response.json([1]))
  assert.deepEqual(await fetchJson('https://x', flaky, 1), [1])
  const gone = async () => new Response('', { status: 404 })
  await assert.rejects(fetchJson('https://x', gone, 1), /404/)
})

test('the fetched list of models is kept until the app brings another one', () => {
  const file = path.join(folder(), 'list.json')
  assert.equal(loadList(file), MODELS)
  const fetched = [...MODELS].reverse()
  saveList(file, fetched)
  assert.deepEqual(loadList(file), fetched)
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/"insteadOf":"./, '"insteadOf":"x'))
  assert.equal(loadList(file), MODELS)
  fs.writeFileSync(file, '{')
  assert.equal(loadList(file), MODELS)
})

test('an update is found, downloaded, checked and not downloaded twice', async () => {
  const installer = crypto.randomBytes(1000)
  const sha256 = crypto.createHash('sha256').update(installer).digest('hex')
  const computer = `${process.platform}-${process.arch}`
  let downloads = 0
  let body = installer
  /** @type {ConstructorParameters<typeof Updates>[0]} */
  const options = {
    version: '1.0.0',
    folder: path.join(folder(), 'update'),
    app: null,
    onChange: () => {},
    request: async (url) => {
      if (url.endsWith('/releases.json')) {
        const file = { size: installer.length, sha256 }
        return Response.json({ releases: [{ ...entry, files: { [computer]: file } }] })
      }
      downloads++
      return new Response(new Uint8Array(body))
    },
  }
  const updates = new Updates(options)
  assert.equal(await updates.check(), 'new')
  body = crypto.randomBytes(1000)
  await updates.download()
  assert.equal(updates.current?.problem, 'damaged')
  assert.ok(!fs.existsSync(updates.file))
  body = installer
  await updates.download()
  assert.equal(updates.current?.step, 'ready')
  assert.deepEqual(fs.readFileSync(updates.file), installer)
  // After the app was closed and opened again.
  const later = new Updates(options)
  await later.check()
  await later.download()
  assert.equal(later.current?.step, 'ready')
  assert.equal(downloads, 2)
})

test('replacing the app', { skip: process.platform !== 'darwin' }, async () => {
  const place = folder()
  const makeApp = (/** @type {string} */ at, /** @type {string} */ says) => {
    fs.mkdirSync(path.join(at, 'Contents/MacOS'), { recursive: true })
    fs.writeFileSync(path.join(at, 'Contents/Info.plist'), '<plist version="1.0"><dict><key>CFBundleExecutable</key><string>x</string><key>CFBundleIdentifier</key><string>test.x</string></dict></plist>') // prettier-ignore
    fs.writeFileSync(path.join(at, 'Contents/MacOS/x'), `#!/bin/sh\necho ${says}\n`, {
      mode: 0o755,
    })
  }
  const source = path.join(place, 'source')
  makeApp(path.join(source, 'SarDam.app'), 'new')
  execFileSync('/usr/bin/codesign', ['--sign', '-', path.join(source, 'SarDam.app')], { stdio: 'ignore' }) // prettier-ignore
  const dmg = path.join(place, 'new.dmg')
  execFileSync('/usr/bin/hdiutil', ['create', '-quiet', '-srcfolder', source, '-format', 'UDZO', dmg]) // prettier-ignore
  const apps = path.join(place, 'Apps')
  const app = path.join(apps, 'SarDam.app')
  makeApp(app, 'old')
  const says = () => execFileSync(path.join(app, 'Contents/MacOS/x'), { encoding: 'utf8' }).trim()

  const broken = path.join(place, 'broken.dmg')
  fs.writeFileSync(broken, 'not a disk')
  await assert.rejects(replaceApp(broken, app))
  assert.equal(says(), 'old')
  assert.deepEqual(fs.readdirSync(apps), ['SarDam.app'])

  const work = await replaceApp(dmg, app)
  assert.equal(says(), 'new')
  assert.deepEqual(fs.readdirSync(work).sort(), ['disk', 'old.app'])
})
