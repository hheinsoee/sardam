/** @import { CatalogueModel } from '../src/shared/types.js' */
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { DEFAULTS, parseSettings } from '../src/core/settings.js'
import { toText } from '../src/core/transcript.js'
import { ModelStore } from '../src/main/model-store.js'
import { loadSettings, saveSettings } from '../src/main/settings-file.js'

const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sardam-'))

test('settings: missing, saved, damaged and partly wrong files', () => {
  const file = path.join(folder(), 'settings.json')
  assert.deepEqual(loadSettings(file, DEFAULTS), DEFAULTS)
  saveSettings(file, { ...DEFAULTS, language: 'en', width: 900 })
  assert.equal(loadSettings(file, DEFAULTS).width, 900)
  fs.writeFileSync(file, '{"language":')
  assert.deepEqual(loadSettings(file, DEFAULTS), DEFAULTS)
  assert.ok(fs.existsSync(`${file}.damaged`))
  const mixed = parseSettings({
    language: 'xx',
    target: 'yy',
    width: 5,
    textSize: 28,
    place: { x: 1 },
  })
  assert.deepEqual(mixed, { ...DEFAULTS, width: 440, textSize: 28 })
})

test('models: added by hand, renamed, incomplete, damaged and unsupported', async () => {
  const downloads = folder()
  const speech = Buffer.concat([Buffer.from('lmgg'), Buffer.alloc(996, 1)])
  const translation = Buffer.concat([Buffer.from('GGUF'), Buffer.alloc(1996, 2)])
  /** @param {Buffer} data */
  const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex')
  const more = { licence: 'MIT', memory: 1, page: 'https://example.com', about: { en: 'x' } }
  /** @type {CatalogueModel[]} */
  const known = [
    { id: 's', role: 'speech', kind: 'whisper', name: 'S', size: 1000, sha256: sha256(speech), ...more }, // prettier-ignore
    { id: 't', role: 'translation', kind: 'voxnexus', name: 'T', size: 2000, sha256: sha256(translation), ...more }, // prettier-ignore
  ]
  /** @param {string} name @param {Buffer} data */
  const put = (name, data) => {
    fs.writeFileSync(path.join(downloads, name), data)
    return path.join(downloads, name)
  }
  const store = new ModelStore(path.join(folder(), 'models'), known)
  assert.deepEqual((await store.scan()).ready, { speech: null, translation: null })

  assert.equal(await store.add(put('part.gguf', translation.subarray(0, 700))), 'incomplete')
  assert.equal(await store.add(put('bad.gguf', Buffer.concat([translation.subarray(0, 1999), speech.subarray(9, 10)]))), 'incomplete') // prettier-ignore
  assert.equal(await store.add(put('cat.bin', Buffer.from('a picture of a cat'))), 'unsupported')
  assert.ok(typeof (await store.add(put('any name.bin', speech))) !== 'string')
  // The second way: put the file in the folder yourself.
  fs.writeFileSync(path.join(store.folder, 'renamed.gguf'), translation)
  fs.writeFileSync(path.join(store.folder, 'other.bin'), 'nothing')

  const { ready, problems } = await store.scan()
  assert.equal(ready.speech?.id, 's')
  assert.equal(ready.translation?.id, 't')
  assert.deepEqual(problems, [{ file: 'other.bin', problem: 'unsupported' }])
  assert.ok(!fs.readdirSync(store.folder).some((name) => name.endsWith('.part')))
})

/** A tiny GGUF file. @param {Record<string, string | number>} about */
function gguf(about) {
  const u32 = (/** @type {number} */ n) => Buffer.from(new Uint32Array([n]).buffer)
  const u64 = (/** @type {number} */ n) => Buffer.from(new BigUint64Array([BigInt(n)]).buffer)
  const text = (/** @type {string} */ s) =>
    Buffer.concat([u64(Buffer.byteLength(s)), Buffer.from(s)])
  const entries = Object.entries(about)
  const words = Buffer.concat([text('words'), u32(9), u32(8), u64(3), ...['a', 'ဘ', ''].map(text)])
  return Buffer.concat([
    ...[Buffer.from('GGUF'), u32(3), u64(1), u64(entries.length + 1), words],
    ...entries.map(([key, v]) =>
      Buffer.concat([text(key), ...(typeof v === 'string' ? [u32(8), text(v)] : [u32(4), u32(v)])]),
    ),
    ...[text('weights'), u32(1), u64(500), u32(0), u64(0), Buffer.alloc(2000)],
  ])
}

test('models: any chat or translation model in GGUF format can be chosen', async () => {
  const store = new ModelStore(path.join(folder(), 'models'), [])
  await store.scan()
  /** @param {string} name @param {Record<string, string | number>} about @param {number} [cut] */
  const put = (name, about, cut) =>
    fs.writeFileSync(path.join(store.folder, name), gguf(about).subarray(0, cut))
  const chat = { 'general.architecture': 'gemma3', 'tokenizer.chat_template': '{{ messages }}' }
  put('b-chat.gguf', { ...chat, 'general.name': 'Gemma' })
  put('a-special.gguf', { ...chat, 'tokenizer.chat_template': "x['[source_lang_code]']" })
  put('c-search.gguf', { 'general.architecture': 'bert', 'general.name': 'Search' })
  put('d-part.gguf', { ...chat, 'split.count': 3 })
  put('e-cut.gguf', chat, 150)

  const { ready, installed, problems } = await store.scan({ translation: 'b-chat.gguf' })
  assert.deepEqual(
    installed.map((m) => [m.name, m.kind, m.id]),
    [
      ['a-special', 'translategemma', null],
      ['Gemma', 'chat', null],
    ],
  )
  assert.equal(ready.translation?.name, 'Gemma')
  assert.equal(
    (await store.scan({ translation: 'gone.gguf' })).ready.translation?.name,
    'a-special',
  )
  assert.deepEqual(
    problems.map((p) => p.problem),
    ['unsupported', 'unsupported', 'incomplete'],
  )
})

test('the saved transcript has times, both languages, and survives a failed translation', () => {
  const at = new Date(2026, 11, 29, 9, 5, 7).getTime()
  const line = {
    id: 1,
    at,
    language: /** @type {const} */ ('en'),
    original: 'Hello.',
    target: /** @type {const} */ ('my'),
  }
  assert.equal(
    toText([
      { ...line, translation: 'မင်္ဂလာပါ။' },
      { ...line, translation: null },
    ]),
    '2026-12-29\n\n[09:05:07]\nမင်္ဂလာပါ။\nHello.\n\n[09:05:07]\nHello.\n',
  )
})
