import assert from 'node:assert/strict'
import test from 'node:test'
import { MODELS, fileNameOf, recommended } from '../src/core/models.js'

// These messages are for people who add a model to models.json.
for (const model of MODELS) {
  test(`models.json: ${model.id}`, () => {
    const { id, role, kind, name, licence, size, sha256, memory, url, page, prompt, about } = model
    assert.match(id, /^[a-z0-9.-]+$/, 'id: small letters, numbers, dots and dashes')
    assert.equal(MODELS.filter((m) => m.id === id).length, 1, 'id: already used')
    assert.equal(MODELS.filter((m) => m.sha256 === sha256).length, 1, 'this file is already listed')
    const kinds = role === 'speech' ? ['whisper'] : ['voxnexus', 'translategemma', 'chat']
    assert.ok(kinds.includes(kind), `kind: one of ${kinds.join(', ')}`)
    assert.ok(name && licence, 'name and licence are needed')
    assert.ok(Number.isInteger(size) && size > 1e6, 'size: in bytes')
    assert.match(sha256, /^[0-9a-f]{64}$/, 'sha256: 64 letters and numbers')
    assert.ok(memory > 0 && memory < 100, 'memory: in GB')
    assert.match(page, /^https:\/\//, 'page: a web address')
    if (url) {
      assert.match(url, /^https:\/\//, 'url: a web address')
      assert.match(
        fileNameOf(url),
        /^[^/\\]+\.(bin|gguf)$/,
        'url: must end in a .bin or .gguf file',
      )
      assert.equal(MODELS.filter((m) => m.url && fileNameOf(m.url) === fileNameOf(url)).length, 1, 'url: another model has the same file name') // prettier-ignore
    }
    if (prompt) assert.ok(prompt.includes('{target}') && prompt.includes('{text}'), 'prompt: needs {target} and {text}') // prettier-ignore
    assert.ok(about.en && !/todo/i.test(about.en), 'about.en: say why somebody would choose it')
  })
}

test('the recommended model fits the memory of the computer', () => {
  const model = (/** @type {string} */ id, /** @type {number} */ memory, url = 'https://x/a.bin') =>
    ({ ...MODELS[0], id, memory, url }) // prettier-ignore
  const list = [model('locked', 1, ''), model('large', 4), model('middle', 2), model('small', 1)]
  assert.equal(recommended('speech', 32, list).id, 'large')
  assert.equal(recommended('speech', 8, list).id, 'middle')
  assert.equal(recommended('speech', 2, list).id, 'small')
  for (const role of /** @type {const} */ (['speech', 'translation'])) {
    assert.ok(recommended(role, 8), `nothing to download for ${role}`)
  }
})
