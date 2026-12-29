import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  ChatTranslationEngine,
  ConformerEngine,
  SpeechEngine,
  TranslationEngine,
  cleanAnswer,
  toWav,
} from '../src/main/engines.js'

// Small programs that behave like the real engines, including badly.
const skip = process.platform === 'win32' ? 'uses shebang scripts' : false
/** @param {string} code */
function fake(code) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'engine-')), 'engine.cjs')
  fs.writeFileSync(file, `#!${process.execPath}\n${code}`, { mode: 0o755 })
  return file
}
const flag = () => JSON.stringify(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'flag-')), 'x'))

test('translation: answers in order, and switches language', { skip }, async () => {
  const program =
    fake(`const arg = (n) => process.argv[process.argv.indexOf(n) + 1], from = arg('-s') + '>' + arg('-t')
    require('readline').createInterface({ input: process.stdin }).on('line', (l) => process.stdout.write(from + ':' + l + '\\0'))`)
  const engine = new TranslationEngine({ program, model: 'm' })
  assert.deepEqual(
    await Promise.all([engine.translate('a\nb', 'en', 'my'), engine.translate('c', 'en', 'my')]),
    ['eng_Latn>mya_Mymr:a b', 'eng_Latn>mya_Mymr:c'],
  )
  assert.equal(await engine.translate('d', 'ja', 'my'), 'jpn_Jpan>mya_Mymr:d')
  assert.equal(await engine.translate('e', 'zh', 'zh-Hant'), 'zho_Hans>zho_Hant:e')
  engine.stop()
})
test('translation: one crash is hidden, a second one is reported', { skip }, async () => {
  const once = fake(`const fs = require('fs'), flag = ${flag()}
    process.stdin.on('data', () => { if (!fs.existsSync(flag)) { fs.writeFileSync(flag, ''); process.exit(1) } process.stdout.write('ok\\0') })`)
  const engine = new TranslationEngine({ program: once, model: 'm' })
  assert.equal(await engine.translate('a', 'en', 'my'), 'ok')
  engine.stop()
  const always = new TranslationEngine({ program: fake('process.exit(1)'), model: 'm' })
  await assert.rejects(always.translate('a', 'en', 'my'))
  const missing = new TranslationEngine({ program: '/nowhere', model: 'm' })
  await assert.rejects(missing.translate('a', 'en', 'my'))
})
test('speech: secret path, and a crash recovers on the next try', { skip }, async () => {
  const program =
    fake(`const arg = (n) => process.argv[process.argv.indexOf(n) + 1], fs = require('fs'), flag = ${flag()}
    if (arg('--host') !== '127.0.0.1' || arg('--request-path').length < 30) process.exit(9)
    require('http').createServer((q, s) => {
      if (q.url === arg('--request-path') + '/inference') { if (!fs.existsSync(flag)) { fs.writeFileSync(flag, ''); process.exit(1) } q.resume().on('end', () => s.end(JSON.stringify({ text: ' Hello \\n there.\\n' }))) } else s.end()
    }).listen(Number(arg('--port')), '127.0.0.1')`)
  const engine = new SpeechEngine({ program, model: 'm' })
  assert.equal(await engine.transcribe(new Int16Array(1600), 'en'), 'Hello there.')
  engine.stop()
  await assert.rejects(new SpeechEngine({ program: '/nowhere', model: 'm' }).start())
  assert.throws(() => engine.transcribe(new Int16Array(1), /** @type {any} */ ('xx')))
})
test('speech for one language: sends the sound, and hides one crash', { skip }, async () => {
  const program = fake(`const fs = require('fs'), flag = ${flag()}; let all = Buffer.alloc(0)
    process.stdin.on('data', (d) => { all = Buffer.concat([all, d])
      for (let n; all.length >= 4 && all.length >= 4 + (n = all.readUInt32LE(0)) * 2; all = all.subarray(4 + n * 2)) {
        if (n === 3 && !fs.existsSync(flag)) { fs.writeFileSync(flag, ''); process.exit(1) }
        process.stdout.write(n + ' ' + (n ? all.readInt16LE(4 + (n - 1) * 2) : '') + '\\0') } })`)
  const engine = new ConformerEngine({ program, model: 'm' })
  await engine.start()
  const all = new Int16Array([7, 8, -9, 10])
  assert.equal(await engine.transcribe(all.subarray(0, 3)), '3 -9')
  assert.deepEqual(
    await Promise.all([engine.transcribe(all), engine.transcribe(all.subarray(0, 2))]),
    ['4 10', '2 8'],
  )
  engine.stop()
  await assert.rejects(new ConformerEngine({ program: '/nowhere', model: 'm' }).start())
})
test('other models: waits while loading, and asks each kind in its own way', { skip }, async () => {
  const program =
    fake(`const arg = (n) => process.argv[process.argv.indexOf(n) + 1], prefix = arg('--api-prefix'); let asked = 0
    if (arg('--host') !== '127.0.0.1' || prefix.length < 30) process.exit(9)
    require('http').createServer((q, s) => {
      if (q.url === prefix + '/health') { s.statusCode = asked++ < 2 ? 503 : 200; return s.end() }
      let body = ''; q.on('data', (d) => (body += d)).on('end', () => { const { messages, chat_template_kwargs: k } = JSON.parse(body)
        s.end(JSON.stringify({ choices: [{ message: { content: '<think>hm</think>\\n"' + (k ? k.source_lang_code + '>' + k.target_lang_code + ' ' : '') + messages[0].content + '"' } }] })) })
    }).listen(Number(arg('--port')), '127.0.0.1')`)
  const chat = new ChatTranslationEngine({ program, model: 'm', kind: 'chat' })
  const answer = await chat.translate('Hello.', 'en', 'my')
  assert.match(answer, /^Translate this English speech into Burmese\..* Hello\.$/)
  chat.stop()
  const special = new ChatTranslationEngine({ program, model: 'm', kind: 'translategemma' })
  assert.equal(await special.translate('Hello.', 'en', 'my'), 'en>my Hello.')
  special.stop()
})
test('answers of chat models lose their thoughts and quotes', () => {
  assert.equal(cleanAnswer('<think>\nlong\n</think>\n\n“Hallo.”\n'), 'Hallo.')
  assert.equal(cleanAnswer('<think>never finished'), '')
  assert.equal(cleanAnswer('Er sagte "ja".'), 'Er sagte "ja".')
})
test('the WAV header is right', () => {
  const wav = toWav(new Int16Array(16000))
  assert.equal(wav.length, 32044)
  assert.equal(wav.readUInt32LE(40), 32000)
  assert.equal(wav.toString('latin1', 0, 4) + wav.toString('latin1', 8, 12), 'RIFFWAVE')
})
