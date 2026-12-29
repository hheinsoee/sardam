import assert from 'node:assert/strict'
import test from 'node:test'
import { LiveText, split, withoutDone } from '../src/core/live-text.js'

/** @param {string} t @param {boolean} [speaking] */
const ja = (t, speaking) => split(t, 'ja', speaking)

test('cuts at a polite ending without punctuation', () =>
  assert.deepEqual(ja('予算は決まりましたあとは日程です'), {
    parts: ['予算は決まりました', 'あとは日程です'],
    rest: '',
  }))
test('does not cut inside connected clauses', () => {
  for (const t of [
    '終わりましたが次は',
    '高いですから別の案',
    '来ますので待って',
    '良いですよねって',
    '終わりましたら連絡',
    '行きますかという話',
  ])
    assert.deepEqual(ja(t).parts, [], t)
})
test('a plain ending before なので is an end', () => {
  assert.deepEqual(ja('遅れるかもしれないなので早めに連絡'), {
    parts: ['遅れるかもしれない'],
    rest: 'なので早めに連絡',
  })
  assert.deepEqual(ja('大事なので連絡').parts, [])
})
test('a quoted question is not an end', () =>
  assert.deepEqual(ja('品質って何?ということです。').parts, ['品質って何?ということです。']))
test('cuts at a clause only when the part is long', () => {
  assert.deepEqual(ja('高いですが、買う').parts, [])
  assert.deepEqual(
    ja('来月の予算については先週の会議で一度話しましたが、まだ決まっていない').parts,
    ['来月の予算については先週の会議で一度話しましたが、'],
  )
})
test('a comma after a clause is enough once the part is long', () => {
  assert.deepEqual(
    ja('昨日の午後に三つの違う携帯電話で支払い画面を確認して、そのあと古いタブレット').rest,
    'そのあと古いタブレット',
  )
  assert.deepEqual(ja('昨日は、会議で').parts, [])
  for (const t of [
    '1つ目は、金額の表示が間違っているという問題で2つ目は、確認メール',
    'はい、不自然な日本語をね、話すのは恥ずかしいとか、怖い、嫌だって、思う人',
  ])
    assert.deepEqual(ja(t).parts, [], t)
  assert.deepEqual(
    split('After talking with the finance team for almost two hours this morning, I decided', 'en')
      .rest,
    'I decided',
  )
  assert.deepEqual(
    split('The new servers for the office in Yangon will cost us about 5,000 dollars', 'en').parts,
    [],
  )
  assert.equal(
    split('You already finished the payment page and the login page last week, right?', 'en').parts
      .length,
    1,
  )
})
test('the end is not trusted while speaking', () => {
  assert.deepEqual(ja('確認します', true).parts, [])
  assert.deepEqual(ja('確認します', false).parts, ['確認します'])
})
test('English: decimals, titles, long clauses', () => {
  assert.deepEqual(split('We grew 2.5 percent. Ask Mr. Lee', 'en'), {
    parts: ['We grew 2.5 percent.'],
    rest: 'Ask Mr. Lee',
  })
  assert.deepEqual(
    split(
      'We finished the payment work and most of the testing last week, but the login page',
      'en',
    ).rest,
    'but the login page',
  )
})
test('removes translated text even when the words changed slightly', () => {
  assert.equal(withoutDone('予算は決まりました。あとは日程', '予算が決まりました'), 'あとは日程')
  assert.equal(withoutDone('あとは', ''), 'あとは')
})
test('while speaking, a part needs two matching recognitions and is given once', () => {
  const l = new LiveText('ja')
  assert.deepEqual(l.speaking('予算は決まりました次は'), [])
  assert.deepEqual(l.speaking('予算は決まりました。次は日程'), ['予算は決まりました。'])
  assert.deepEqual(l.speaking('予算は決まりました。次は日程の話'), [])
  assert.equal(l.preview, '次は日程の話')
  assert.deepEqual(l.paused('予算は決まりました。次は日程の話をします。'), [
    '次は日程の話をします。',
  ])
  assert.equal(l.held, '')
})
test('an open sentence continues in the next segment', () => {
  const l = new LiveText('ja')
  assert.deepEqual(l.paused('はい、今日は'), [])
  assert.deepEqual(l.speaking('予算を決めます次に'), [])
  assert.deepEqual(l.speaking('予算を決めます次に日程'), ['はい、今日は予算を決めます'])
  assert.deepEqual(l.paused('予算を決めます次に日程です'), ['次に日程です'])
})
test('a full stop at a forced cut is ignored', () => {
  const l = new LiveText('ja')
  assert.deepEqual(l.paused('予算を決めます。表示が違っ。', true), ['予算を決めます。'])
  assert.deepEqual(l.paused('ています。'), ['表示が違っています。'])
})
test('silence ends a sentence, once', () => {
  const l = new LiveText('ja')
  l.paused('そうだよ')
  assert.deepEqual(l.quiet(), ['そうだよ'])
  assert.deepEqual(l.quiet(), [])
})

test('English without punctuation is cut before a new sentence or a joining word', () => {
  assert.deepEqual(split("don't forget to be a part of it There are two expressions", 'en').parts, [
    "don't forget to be a part of it",
  ])
  assert.deepEqual(split('I think I like it', 'en').parts, [])
  const long =
    'we wanted to finish the new payment page before the end of this month with the whole team'
  assert.equal(split(`${long} because the customer asked for it`, 'en').parts.length, 0)
  assert.deepEqual(split(`${long} in Yangon because the customer asked`, 'en'), {
    parts: [`${long} in Yangon`],
    rest: 'because the customer asked',
  })
})

test('while speaking, a part followed by enough text does not wait for a second look', () => {
  const live = new LiveText('en')
  assert.deepEqual(live.speaking('The budget is ready. Next week we will talk about the'), [
    'The budget is ready.',
  ])
  assert.deepEqual(new LiveText('en').speaking('The budget is ready. Next week'), [])
})

test('the capital letter of a new recording does not end the open sentence', () => {
  const live = new LiveText('en')
  assert.deepEqual(live.paused('Today we start with'), [])
  assert.deepEqual(live.paused('It and then the budget.'), [
    'Today we start with it and then the budget.',
  ])
})

test('three dots do not end a sentence', () => {
  const live = new LiveText('en')
  assert.deepEqual(live.paused('There were...'), [])
  assert.deepEqual(live.paused('a couple of rockets.'), ['There were a couple of rockets.'])
})

test('other languages are cut at their own punctuation', () => {
  /** @type {[import('../src/shared/languages.js').LanguageCode, string, string[], string][]} */
  const cases = [
    ['de', 'Wir treffen uns am 3. Mai, z. B. um zehn. Danach sprechen wir', ['Wir treffen uns am 3. Mai, z. B. um zehn.'], 'Danach sprechen wir'],
    ['fr', 'Bonjour à tous. Le prix est de 3,5 euros', ['Bonjour à tous.'], 'Le prix est de 3,5 euros'],
    ['ar', 'هل تسمعني؟ نبدأ الآن', ['هل تسمعني؟'], 'نبدأ الآن'],
    ['hi', 'नमस्ते। हम शुरू करते हैं', ['नमस्ते।'], 'हम शुरू करते हैं'],
    ['zh', '大家好。今天我们先看一下', ['大家好。'], '今天我们先看一下'],
    ['my', 'မင်္ဂလာပါ။ ဒီနေ့ ကျောင်း', ['မင်္ဂလာပါ။'], 'ဒီနေ့ ကျောင်း'],
    ['my', 'ဒီနေ့ စပါမယ် အားလုံး ရောက်ပြီလား သူသည် ဆရာ', ['ဒီနေ့ စပါမယ်', 'အားလုံး ရောက်ပြီလား'], 'သူသည် ဆရာ'],
    ['ko', '안녕하세요. 오늘은', ['안녕하세요.'], '오늘은'],
  ] // prettier-ignore
  for (const [language, text, parts, rest] of cases) {
    assert.deepEqual(split(text, language), { parts, rest }, language)
  }
  // Thai has no full stops: a space is a cut once the part is long enough.
  const thai = 'สวัสดีครับทุกคนวันนี้เราจะมาพูดถึงเรื่องสำคัญ แล้วก็เรื่องอื่น'
  assert.deepEqual(split(thai, 'th').parts, ['สวัสดีครับทุกคนวันนี้เราจะมาพูดถึงเรื่องสำคัญ'])
})
