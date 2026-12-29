import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { ENGLISH, localeFor, readLocale } from '../src/core/locales.js'
import { LocaleStore } from '../src/main/locale-store.js'
import {
  LANGUAGES,
  TARGETS,
  isLocaleCode,
  languageList,
  needsTranslation,
} from '../src/shared/languages.js'

const read = (/** @type {string} */ file) => JSON.parse(fs.readFileSync(file, 'utf8'))

// These messages are for people who translate the app.
for (const file of fs.readdirSync('locales')) {
  test(`locales/${file}`, () => {
    const code = path.basename(file, '.json')
    const { name, texts, languages = {} } = read(`locales/${file}`)
    assert.ok(isLocaleCode(code), 'the file name: a standard code (BCP 47), such as th or pt-BR')
    assert.ok(name && readLocale({ name, texts }), 'name: the language in its own words')
    for (const [key, text] of Object.entries(texts)) {
      assert.ok(key in ENGLISH.texts, `${key} is not in en.json`)
      assert.ok(typeof text === 'string' && text.trim(), `${key} has no text`)
    }
    for (const key of Object.keys(languages)) assert.ok(isLocaleCode(key), `languages: ${key}`)
    // The other languages may have gaps, which are shown in English.
    if (code === 'my') assert.deepEqual(Object.keys(texts).sort(), Object.keys(ENGLISH.texts).sort()) // prettier-ignore
  })
}

test('a language from the internet: gaps and nonsense are shown in English', () => {
  const locale = readLocale({
    name: 'ไทย',
    texts: { start: 'เริ่ม', stop: 5, save: ' ', unknown: 'x' },
    languages: { ja: 'ญี่ปุ่น', '../x': 'y' },
  })
  assert.deepEqual(locale?.texts, { ...ENGLISH.texts, start: 'เริ่ม' })
  assert.deepEqual(locale?.languages, { ja: 'ญี่ปุ่น' })
  for (const data of [null, [], { name: 'x' }, { name: 'x', texts: {} }, { texts: { start: 'x' } }])
    assert.equal(readLocale(data), null)
  for (const code of ['my', 'zh-Hant', 'pt-BR', 'tl', 'fil']) assert.ok(isLocaleCode(code), code)
  for (const code of ['MY', 'zh_TW', 'burmese-language', '../en', '', null, 'constructor'])
    assert.ok(!isLocaleCode(code), String(code))
})

test('the first language of the system decides the language of the app', () => {
  const have = ['en', 'my', 'zh-Hant']
  assert.equal(localeFor('my-MM', have), 'my')
  assert.equal(localeFor('zh-Hant-TW', have), 'zh-Hant')
  assert.equal(localeFor('fr-FR', have), 'en')
  assert.equal(localeFor(undefined, have), 'en')
})

test('languages on GitHub can be listed, fetched and kept for this version', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sardam-'))
  const thai = { name: 'ไทย', texts: { start: 'เริ่ม' } }
  const make = (/** @type {string} */ version) =>
    new LocaleStore({
      bundled: 'locales',
      folder,
      version,
      request: async (url) =>
        url.includes('/contents/locales')
          ? Response.json([{ name: 'th.json' }, { name: 'en.json' }, { name: 'README.md' }, null])
          : Response.json(url.endsWith('/th.json') ? thai : {}),
    })
  const store = make('1.0.0')
  assert.deepEqual(await store.online(), [
    { code: 'en', name: 'English' },
    { code: 'th', name: 'ไทย' },
  ])
  assert.equal(store.get('th'), ENGLISH)
  await store.fetch('th')
  assert.equal(store.get('th').texts.start, 'เริ่ม')
  await assert.rejects(store.fetch('fr'))
  assert.equal(make('1.0.0').get('th').name, 'ไทย')
  assert.deepEqual(make('1.0.1').codes.sort(), ['en', 'my'])
  assert.deepEqual(fs.readdirSync(folder), [])
})

test('every language has a name in both interface languages', () => {
  for (const uiLanguage of ['en', 'my']) {
    const locale = readLocale(read(`locales/${uiLanguage}.json`)) ?? ENGLISH
    const state = { settings: { uiLanguage }, locale }
    for (const list of [languageList(LANGUAGES, state), languageList(TARGETS, state)]) {
      assert.ok(list.length > 30)
      assert.ok(list.every(({ code, name }) => name && name !== code))
      assert.equal(new Set(list.map((l) => l.name)).size, list.length)
    }
  }
})
test('the same language on both sides needs no translation', () => {
  assert.equal(needsTranslation('en', 'my'), true)
  assert.equal(needsTranslation('en', 'en'), false)
  assert.equal(needsTranslation('zh', 'zh-Hant'), false)
  assert.equal(needsTranslation('ja', 'none'), false)
})
