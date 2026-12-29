import assert from 'node:assert/strict'
import test from 'node:test'
import { LANGUAGES, TARGETS, needsTranslation } from '../src/shared/languages.js'
import { languageList } from '../src/shared/strings.js'

test('every language has a name in both interface languages', () => {
  for (const ui of /** @type {const} */ (['en', 'my'])) {
    for (const list of [languageList(LANGUAGES, ui), languageList(TARGETS, ui)]) {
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
