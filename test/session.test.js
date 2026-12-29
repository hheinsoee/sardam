/** @import { SessionEvent } from '../src/core/session.js' */
import assert from 'node:assert/strict'
import test from 'node:test'
import { cleanText } from '../src/core/clean-text.js'
import { Session } from '../src/core/session.js'

const sound = (seconds = 5) => new Int16Array(16000 * seconds)

/** @param {(string | Error)[]} answers What the speech engine returns, in order. @param {(text: string) => Promise<string>} [translate] */
function start(answers, translate = async (text) => `my:${text}`) {
  /** @type {SessionEvent[]} */
  const events = []
  const heard = { count: 0 }
  const session = new Session({
    transcriber: {
      async transcribe() {
        heard.count++
        const answer = answers.shift() ?? ''
        if (answer instanceof Error) throw answer
        return answer
      },
    },
    translator: { translate },
    emit: (event) => events.push(event),
  })
  const lines = () =>
    events.flatMap((e) => (e.type === 'line' ? [[e.line.original, e.line.translation]] : []))
  return { session, events, lines, heard }
}

test('lines keep their order and silence finishes the open sentence', async () => {
  const { session, lines } = start(['Hello everyone. We start with', 'the budget'])
  await session.begin('en', 'my')
  session.speech({ pcm: sound(), reason: 'pause' })
  session.speech({ pcm: sound(), reason: 'pause' })
  await session.quiet()
  assert.deepEqual(lines(), [
    ['Hello everyone.', 'my:Hello everyone.'],
    ['We start with the budget', 'my:We start with the budget'],
  ])
})
test('a failed translation keeps the original and the session goes on', async () => {
  const { session, lines } = start(['One is bad.', 'Two is fine.'], async (text) => {
    if (text.startsWith('One')) throw new Error('crash')
    return 'ok'
  })
  await session.begin('en', 'my')
  session.speech({ pcm: sound(), reason: 'pause' })
  session.speech({ pcm: sound(), reason: 'pause' })
  await session.quiet()
  assert.deepEqual(lines(), [
    ['One is bad.', null],
    ['Two is fine.', 'ok'],
  ])
})
test('a failed recognition is reported and the next segment still works', async () => {
  const { session, events, lines } = start([new Error('server stopped'), 'We are back.'])
  await session.begin('en', 'my')
  session.speech({ pcm: sound(), reason: 'pause' })
  session.speech({ pcm: sound(), reason: 'pause' })
  await session.quiet()
  assert.ok(events.some((e) => e.type === 'error'))
  assert.equal(lines().length, 1)
})
test('only the newest copy of unfinished speech is recognised', async () => {
  const { session, heard } = start([])
  await session.begin('en', 'my')
  for (let i = 0; i < 5; i++) session.partial(sound())
  session.speech({ pcm: sound(), reason: 'pause' })
  await session.quiet()
  assert.equal(heard.count, 1)
})
test('it says when it is running behind, and when it has caught up', async () => {
  const { session, events } = start([])
  await session.begin('en', 'my')
  for (let i = 0; i < 4; i++) session.speech({ pcm: sound(), reason: 'pause' })
  await session.quiet()
  assert.deepEqual(
    events.flatMap((e) => (e.type === 'behind' ? [e.behind] : [])),
    [true, false],
  )
})
test('changing the language finishes the open sentence in the old one', async () => {
  /** @type {string[]} */
  const used = []
  const { session } = start(['We start with'])
  session.translator = { translate: async (_text, from) => (used.push(from), 'ok') }
  await session.begin('en', 'my')
  session.speech({ pcm: sound(), reason: 'pause' })
  await session.begin('ja', 'my')
  assert.deepEqual(used, ['en'])
})

test('captions only, and the same language on both sides, never ask the translator', async () => {
  const { session, events } = start(['Hello everyone.', 'And goodbye.'], async () => {
    throw new Error('it was asked')
  })
  await session.begin('en', 'none')
  session.speech({ pcm: sound(), reason: 'pause' })
  await session.begin('en', 'en')
  session.speech({ pcm: sound(), reason: 'pause' })
  await session.quiet()
  const lines = events.flatMap((e) => (e.type === 'line' ? [e.line] : []))
  assert.deepEqual(
    lines.map((l) => [l.original, l.target, l.translation]),
    [
      ['Hello everyone.', null, null],
      ['And goodbye.', null, null],
    ],
  )
})

test('another target while somebody speaks: nothing is lost and nothing is repeated', async () => {
  const { session, events } = start(
    [
      'Good morning everyone. We begin with the news from the city',
      'Good morning everyone. We begin with the news from the city today.',
    ],
    async (text) => `A ${text}`,
  )
  await session.begin('en', 'none')
  session.partial(sound())
  await session.change('en', 'es', { translate: async (text, _from, to) => `${to} ${text}` })
  session.speech({ pcm: sound(), reason: 'pause' })
  await session.quiet()
  const lines = events.flatMap((e) => (e.type === 'line' ? [e.line.translation ?? e.line.original] : [])) // prettier-ignore
  assert.deepEqual(lines, [
    'Good morning everyone.',
    'es We begin with the news from the city today.',
  ])
})

test('noise, invented phrases and repeats are removed', () => {
  assert.equal(cleanText(' . ', 16000), null)
  assert.equal(cleanText('ご視聴ありがとうございました', 16000), null)
  assert.equal(cleanText('Thank you for watching!', 16000), null)
  assert.equal(cleanText('Thank you for watching!', 48000), 'Thank you for watching!')
  assert.equal(cleanText('はいはいはいはい、始めます', 48000), 'はい、始めます')
  assert.equal(
    cleanText('Turkey hosts over 3 million refugees, Turkey hosts over 3 million refugees', 48000),
    'Turkey hosts over 3 million refugees',
  )
  for (const text of ['It costs 1000000 kyat', 'いろいろあります', 'That is very very good']) {
    assert.equal(cleanText(text, 48000), text)
  }
})
