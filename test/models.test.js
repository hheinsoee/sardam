import assert from 'node:assert/strict'
import test from 'node:test'
import list from '../models.json' with { type: 'json' }
import {
  MODELS,
  bestFor,
  isTwin,
  keepOwned,
  mistakesIn,
  readList,
  pickModel,
  recommended,
} from '../src/core/models.js'
import { LANGUAGES, isLanguage, isTarget } from '../src/shared/languages.js'

// These messages are for people who add a model to models.json.
for (const model of MODELS) {
  test(`models.json: ${model.id}`, () => {
    assert.deepEqual(mistakesIn(model), [])
    for (const code of model.recommend_lang ?? []) {
      const isKnown = model.role === 'speech' ? isLanguage(code) : isTarget(code)
      assert.ok(isKnown, `recommend_lang: ${code} is not in src/shared/languages.js`)
    }
    const twins = MODELS.filter((m) => m !== model && isTwin(m, model))
    assert.equal(twins.length, 0, 'this id, file or file name is already on the list')
  })
}

test('a list from the internet: entries this version cannot use are left out', () => {
  assert.deepEqual(readList(list), MODELS)
  const [first] = MODELS
  const wrong = [
    null,
    'text',
    { ...first, id: 'a', sha256: 'b'.repeat(64), kind: 'from-the-future' },
    { ...first, id: 'b', sha256: 'c'.repeat(64), role: 'constructor' },
    { ...first, id: 'c', sha256: 'd'.repeat(64), url: 'https://example.com/..%2F..%2Fx.bin' },
    { ...first, id: 'd', sha256: 'e'.repeat(64), url: 'http://example.com/x.bin' },
    { ...first, id: 'e', sha256: 'f'.repeat(64), url: 'https://example.com/%.bin' },
    { ...first, id: 'f', sha256: '0'.repeat(64), page: 'file:///etc/passwd' },
    { ...first, id: 'g', sha256: '1'.repeat(64), about: { en: 'x', my: {} } },
    { ...first, id: 'h', sha256: '2'.repeat(64), recommend_lang: 'my' },
    { ...first, id: 'i', sha256: '3'.repeat(64), recommend_lang: ['Burmese'] },
    { ...first, id: 'j', sha256: '4'.repeat(64), languages: ['xx'] },
    { ...first, id: 'k', sha256: '5'.repeat(64), kind: 'conformer' }, // which languages?
    { ...first, id: 'l', sha256: '6'.repeat(64), avoid_lang: 'my' },
    first, // twice
  ]
  assert.deepEqual(readList({ models: [...MODELS, ...wrong] }), MODELS)
  for (const data of [null, [], {}, { models: {} }, { models: [first] }]) {
    assert.equal(readList(data), null) // nothing that translates, so it is not enough
  }
})

test('a new list never takes away a model that somebody has', () => {
  const [a, b, c] = MODELS
  const newB = { ...b, sha256: 'a'.repeat(64) } // the same id with another file
  assert.deepEqual(keepOwned([c], [a, b, c], [a.id, null]), [c, a])
  assert.deepEqual(keepOwned([a, newB], [a, b], [b.id]), [a, b])
  assert.deepEqual(keepOwned([a, newB], [a, b], []), [a, newB])
})

test('a speech model that knows one language is used only for that language', () => {
  const place = { path: '/x', size: 1, name: 'x', role: /** @type {const} */ ('speech') }
  const whisper = { ...place, id: 'w', kind: /** @type {const} */ ('whisper'), file: 'w.bin' }
  const small = { ...whisper, id: 's', file: 's.bin' }
  const burmese = { ...place, id: 'b', kind: /** @type {const} */ ('conformer'), file: 'b.gguf', languages: [/** @type {const} */ ('my')] } // prettier-ignore
  const installed = [whisper, small, burmese]
  assert.equal(pickModel(installed, 'speech', 'b.gguf', 'my'), burmese)
  assert.equal(pickModel(installed, 'speech', 'b.gguf', 'en'), whisper)
  assert.equal(pickModel(installed, 'speech', 's.bin', 'my'), small)
  assert.equal(pickModel([burmese], 'speech', 'b.gguf', 'en'), null)
  assert.equal(recommended('speech', 8, 'my')?.id, 'myanmar-asr-f16')
  // One that writes nonsense for a language is never used for it, even when somebody chose it.
  const useless = { ...whisper, avoid_lang: ['my'] }
  assert.equal(pickModel([useless, burmese], 'speech', 'w.bin', 'my'), burmese)
  assert.equal(pickModel([useless], 'speech', 'w.bin', 'my'), null)
  assert.equal(pickModel([useless], 'speech', 'w.bin', 'en'), useless)
  assert.equal(recommended('speech', 8, 'th')?.kind, 'whisper')
})
test('there is a speech model to download for every spoken language', () => {
  for (const code of Object.keys(LANGUAGES)) {
    assert.ok(recommended('speech', 8, code), `every speech model on the list avoids ${code}`)
  }
})
test('the recommended model fits the memory of the computer', () => {
  const model = (/** @type {string} */ id, /** @type {number} */ memory, url = 'https://x/a.bin') =>
    ({ ...MODELS[0], id, memory, url }) // prettier-ignore
  const some = [model('locked', 1, ''), model('large', 4), model('middle', 2), model('small', 1)]
  assert.equal(recommended('speech', 32, '', some)?.id, 'large')
  assert.equal(recommended('speech', 8, '', some)?.id, 'middle')
  assert.equal(recommended('speech', 2, '', some)?.id, 'small')
  // One that is recommended for the language goes first, if it fits.
  const byLanguage = some.map((m) => ({ ...m, recommend_lang: [m.id === 'small' ? 'th' : 'ja'] }))
  assert.equal(recommended('speech', 32, 'th', byLanguage)?.id, 'small')
  assert.equal(recommended('speech', 32, 'fr', byLanguage)?.id, 'large')
  assert.equal(recommended('speech', 8, 'ja', byLanguage)?.id, 'middle')
  assert.equal(bestFor('speech', 32, 'th', byLanguage)?.id, 'small')
  assert.equal(bestFor('speech', 32, 'fr', byLanguage), undefined)
  assert.equal(bestFor('translation', 8, 'my')?.id, 'voxnexus-mt-0.6b-q4') // needs an account
  for (const role of /** @type {const} */ (['speech', 'translation'])) {
    assert.ok(recommended(role, 8), `nothing to download for ${role}`)
  }
})
