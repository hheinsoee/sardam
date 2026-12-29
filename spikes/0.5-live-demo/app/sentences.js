// Decides where recognised text may be cut, so long speech is translated in complete parts.
//   strong cut: the sentence is over (punctuation, or a polite Japanese ending even when Whisper left out the 「。」)
//   weak cut:   a comma after a clause, or a clause such as 「…ですが」, used only once the part is already long
const FINAL = '(?:ませんでした|でしょう|ましょう|ください|です|ます|ました|ません|でした)'
// A Japanese comma is a cut only after one of these. After 「2つ目は、」 or 「怖い、」 the meaning is still open.
// 「って」 is allowed as in 「終わって、」 but not as a quote, 「嫌だって、」.
const CLAUSE = '(?:(?<![だいるたよかねん]っ)て|で|ば|[たな]ら|ため|ために|ず|[いうるた]と|ながら|[てで]から|[いるた]し|について|については|場合|場合は|とき|ときは|時|時は)'
const RULES = {
  ja: {
    join: '', weakFrom: 25, tail: 10, forceFrom: 70, holdMax: 110, comma: '、',
    strong: new RegExp(`[。！？!?]+(?!という|っていう|って|と思|と言|と聞|」)|${FINAL}(?:か(?!ら)|よ|ね)*(?![がけしとらりのっんよねか、。！？!?」])|(?<=ない|[たる])(?=なので)`, 'g'),
    weak: new RegExp(`(?:けれども|けども|けれど|けど|(?<=(?<!ない|[たる])な|[たるいすん])ので|のに(?=、)|(?:です|ます|ました|ません|でした|だ)(?:が|し|から))、?|(?<=${CLAUSE})、`, 'g'),
  },
  en: {
    join: ' ', weakFrom: 60, tail: 20, forceFrom: 220, holdMax: 350, comma: ',',
    strong: /(?<!\b(?:Mr|Mrs|Ms|Dr|vs|No|e\.g|i\.e))[.!?]+["”]?(?=\s|$)/g,
    weak: /,(?=\s)/g, // not the comma in 5,000
  },
}

/** Splits text into complete parts and the unfinished rest. While someone is still speaking, the very end is never trusted. */
function split(text, language, speaking = false) {
  const { strong, weak, weakFrom, tail } = RULES[language], cuts = []
  for (const m of text.matchAll(strong)) cuts.push([m.index + m[0].length, true])
  const ends = cuts.map(([at]) => at)
  for (const m of text.matchAll(weak)) {
    const at = m.index + m[0].length
    if (!ends.some((end) => end > at && end - at < tail)) cuts.push([at, false]) // do not leave ", right?" alone
  }
  cuts.sort((a, b) => a[0] - b[0])
  const parts = []; let from = 0
  for (const [at, isStrong] of cuts) {
    if (at <= from || (speaking && at >= text.trimEnd().length) || (!isStrong && at - from < weakFrom)) continue
    parts.push(text.slice(from, at).trim()); from = at
  }
  return { parts: parts.filter((p) => /\p{L}/u.test(p)), rest: text.slice(from).trim() }
}

const SKIP = /[\s。、！？!?.,「」…"”]/
const letters = (s) => [...s.toLowerCase()].filter((c) => !SKIP.test(c)).join('')

/** Removes text that was already translated from the front of a newer recognition of the same sound, which may differ slightly. */
function withoutDone(text, done) {
  const a = letters(done), chars = [...text], at = []
  if (!a) return text
  chars.forEach((c, i) => { if (!SKIP.test(c)) at.push(i) })
  let row = Array.from({ length: at.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= at.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === chars[at[j - 1]].toLowerCase() ? 0 : 1))
    row = next
  }
  let end = row.indexOf(Math.min(...row)); end = end ? at[end - 1] + 1 : 0
  while (end < chars.length && SKIP.test(chars[end])) end++
  return chars.slice(end).join('')
}

/** Follows one speaker. Each call returns the parts that are ready to translate; `held` is what is still open. */
class LiveText {
  constructor(language) { this.language = language; this.rules = RULES[language]; this.held = ''; this.preview = ''; this.nextSegment() }
  nextSegment() { this.done = ''; this.before = [] }
  attach(text) { return this.held && text ? this.held + this.rules.join + text : this.held || text }
  /** The current sound recognised again while the speaker continues. A part counts only when two recognitions agree. */
  speaking(text) {
    const { parts, rest } = split(this.attach(withoutDone(text, this.done)), this.language, true)
    let n = 0; while (n < parts.length && letters(parts[n]) === this.before[n]) n++
    const ready = parts.slice(0, n)
    if (n) { this.done += withoutDone(ready.join(this.rules.join), this.held); this.held = '' }
    this.before = parts.slice(n).map(letters)
    this.preview = [...parts.slice(n), rest].join(this.rules.join).trim()
    return ready
  }
  /** The speaker paused. With `midSpeech` the sound was cut at its length limit instead, so its end means nothing. */
  paused(text, midSpeech = false) {
    const { forceFrom, holdMax, comma } = this.rules
    if (midSpeech) text = text.replace(/[\s。、！？!?.,…]+$/, '') // Whisper ends every recording with a full stop
    const { parts, rest } = split(this.attach(withoutDone(text, this.done)), this.language, midSpeech)
    this.nextSegment(); this.held = rest
    if (rest.length > forceFrom) {
      const at = rest.lastIndexOf(comma) + 1
      if (at > forceFrom / 2) { parts.push(rest.slice(0, at)); this.held = rest.slice(at).trim() } else if (rest.length > holdMax) parts.push(...this.quiet())
    }
    this.preview = this.held
    return parts
  }
  /** Nobody has spoken for a while: whatever is held is the end of the sentence. */
  quiet() { const s = this.held; this.held = ''; this.preview = ''; return s ? [s] : [] }
}
module.exports = { LiveText, split, withoutDone }
