const test = require('node:test'), assert = require('node:assert/strict')
const { LiveText, split, withoutDone } = require('./app/sentences.js')
const ja = (t, speaking) => split(t, 'ja', speaking)

test('cuts at a polite ending without punctuation', () => assert.deepEqual(ja('予算は決まりましたあとは日程です'), { parts: ['予算は決まりました', 'あとは日程です'], rest: '' }))
test('does not cut inside connected clauses', () => {
  for (const t of ['終わりましたが次は', '高いですから別の案', '来ますので待って', '良いですよねって', '終わりましたら連絡', '行きますかという話']) assert.deepEqual(ja(t).parts, [], t)
})
test('a plain ending before なので is an end', () => {
  assert.deepEqual(ja('遅れるかもしれないなので早めに連絡'), { parts: ['遅れるかもしれない'], rest: 'なので早めに連絡' }); assert.deepEqual(ja('大事なので連絡').parts, [])
})
test('a quoted question is not an end', () => assert.deepEqual(ja('品質って何?ということです。').parts, ['品質って何?ということです。']))
test('cuts at a clause only when the part is long', () => {
  assert.deepEqual(ja('高いですが、買う').parts, [])
  assert.deepEqual(ja('来月の予算については先週の会議で一度話しましたが、まだ決まっていない').parts, ['来月の予算については先週の会議で一度話しましたが、'])
})
test('a comma after a clause is enough once the part is long', () => {
  assert.deepEqual(ja('昨日の午後に三つの違う携帯電話で支払い画面を確認して、そのあと古いタブレット').rest, 'そのあと古いタブレット')
  assert.deepEqual(ja('昨日は、会議で').parts, [])
  for (const t of ['1つ目は、金額の表示が間違っているという問題で2つ目は、確認メール', 'はい、不自然な日本語をね、話すのは恥ずかしいとか、怖い、嫌だって、思う人']) assert.deepEqual(ja(t).parts, [], t)
  assert.deepEqual(split('After talking with the finance team for almost two hours this morning, I decided', 'en').rest, 'I decided')
  assert.deepEqual(split('The new servers for the office in Yangon will cost us about 5,000 dollars', 'en').parts, [])
  assert.equal(split('You already finished the payment page and the login page last week, right?', 'en').parts.length, 1)
})
test('the end is not trusted while speaking', () => { assert.deepEqual(ja('確認します', true).parts, []); assert.deepEqual(ja('確認します', false).parts, ['確認します']) })
test('English: decimals, titles, long clauses', () => {
  assert.deepEqual(split('We grew 2.5 percent. Ask Mr. Lee', 'en'), { parts: ['We grew 2.5 percent.'], rest: 'Ask Mr. Lee' })
  assert.deepEqual(split('We finished the payment work and most of the testing last week, but the login page', 'en').rest, 'but the login page')
})
test('removes translated text even when the words changed slightly', () => {
  assert.equal(withoutDone('予算は決まりました。あとは日程', '予算が決まりました'), 'あとは日程'); assert.equal(withoutDone('あとは', ''), 'あとは')
})
test('while speaking, a part needs two matching recognitions and is given once', () => {
  const l = new LiveText('ja')
  assert.deepEqual(l.speaking('予算は決まりました次は'), []); assert.deepEqual(l.speaking('予算は決まりました。次は日程'), ['予算は決まりました。'])
  assert.deepEqual(l.speaking('予算は決まりました。次は日程の話'), []); assert.equal(l.preview, '次は日程の話')
  assert.deepEqual(l.paused('予算は決まりました。次は日程の話をします。'), ['次は日程の話をします。']); assert.equal(l.held, '')
})
test('an open sentence continues in the next segment', () => {
  const l = new LiveText('ja'); assert.deepEqual(l.paused('はい、今日は'), []); assert.deepEqual(l.speaking('予算を決めます次に'), [])
  assert.deepEqual(l.speaking('予算を決めます次に日程'), ['はい、今日は予算を決めます']); assert.deepEqual(l.paused('予算を決めます次に日程です'), ['次に日程です'])
})
test('a full stop at a forced cut is ignored', () => {
  const l = new LiveText('ja'); assert.deepEqual(l.paused('予算を決めます。表示が違っ。', true), ['予算を決めます。']); assert.deepEqual(l.paused('ています。'), ['表示が違っています。'])
})
test('silence ends a sentence, once', () => { const l = new LiveText('ja'); l.paused('そうだよ'); assert.deepEqual(l.quiet(), ['そうだよ']); assert.deepEqual(l.quiet(), []) })
