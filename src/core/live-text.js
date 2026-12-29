/** @import { LanguageCode } from '../shared/languages.js' */

// Decides where recognised text may be cut, so long speech is translated in complete parts.
//   strong cut: the sentence is over (punctuation, or a polite Japanese ending even when Whisper left out the 「。」)
//   long cut:   before a joining word such as "because", used only once an English part is very long
//   weak cut:   a comma after a clause, or a clause such as 「…ですが」, used only once the part is already long
const FINAL = '(?:ませんでした|でしょう|ましょう|ください|です|ます|ました|ません|でした)'
// A Japanese comma is a cut only after one of these. After 「2つ目は、」 or 「怖い、」 the meaning is still open.
// 「って」 is allowed as in 「終わって、」 but not as a quote, 「嫌だって、」.
const CLAUSE =
  '(?:(?<![だいるたよかねん]っ)て|で|ば|[たな]ら|ため|ために|ず|[いうるた]と|ながら|[てで]から|[いるた]し|について|については|場合|場合は|とき|ときは|時|時は)'
// Words that begin an English sentence. "I" is always a capital letter, and "The" is often part of a name.
const STARTERS =
  "There|And|But|So|It|It's|We|We're|You|You're|They|He|She|This|That|That's|These|What|When|Where|Why|Who|How|Let's|Now|Well|Yes|Oh|If|Here|Here's|After|Then|My|Our|Your"
const STARTS = new RegExp(`^(?:${STARTERS}|The)\\b`)
const SUBJECTS = 'i|we|you|he|she|it|they|the|this|that|there|then|if|please'
/** Languages with spaces between words. Only punctuation is trusted, because we have no word lists for them. */
const SPACED = {
  join: ' ',
  weakFrom: 60,
  tail: 20,
  longFrom: Infinity,
  trustAfter: 25,
  forceFrom: 220,
  holdMax: 350,
  comma: ',',
  // Not after a single letter or a small number: "z. B.", "3. Mai".
  strong:
    /(?<!\.|(?:^|[\s.])(?:\p{L}|\d{1,2}|\p{Lu}\p{Ll}{1,2}))(?!\.\.)[.!?؟۔।॥]+["”»]?(?=\s|$)/gu,
  weak: /[,،](?=\s)/g,
  long: /(?!)/g,
}
/** Thai, Khmer and Burmese put spaces between phrases, not words, and Whisper adds little punctuation. */
const PHRASES = {
  ...SPACED,
  weakFrom: 40,
  tail: 10,
  trustAfter: 15,
  forceFrom: 120,
  holdMax: 200,
  comma: ' ',
  strong: /[.!?။៕។]+(?=\s|$)|[။៕។]/g,
  weak: /[၊,]|\s+/g,
}
/**
 * Our Burmese speech model writes no punctuation, only a space where the speaker paused. After one of
 * these endings such a pause is the end of a sentence. "သည်" is not one of them: it also marks the subject.
 */
const BURMESE = {
  ...PHRASES,
  strong: /[.!?။]+(?=\s|$)|။|(?<=တယ်|မယ်|ဘူး|ပါပြီ|လား|လဲ|နော်|ပေါ့|ပါစေ)(?=\s|$)/g,
}
/** @type {Partial<Record<LanguageCode, typeof SPACED>>} */
const RULES = {
  th: PHRASES,
  km: PHRASES,
  my: BURMESE,
  zh: {
    ...SPACED,
    join: '',
    weakFrom: 20,
    tail: 8,
    trustAfter: 10,
    forceFrom: 60,
    holdMax: 100,
    comma: '，',
    strong: /[。！？!?]+/g,
    weak: /[，；,]/g,
  },
  ja: {
    join: '',
    weakFrom: 25,
    tail: 10,
    longFrom: Infinity,
    trustAfter: 12,
    forceFrom: 70,
    holdMax: 110,
    comma: '、',
    strong: new RegExp(
      `[。！？!?]+(?!という|っていう|って|と思|と言|と聞|」)|${FINAL}(?:か(?!ら)|よ|ね)*(?![がけしとらりのっんよねか、。！？!?」])|(?<=ない|[たる])(?=なので)`,
      'g',
    ),
    long: /(?!)/g, // Japanese clauses already end with a comma or a known ending
    weak: new RegExp(
      `(?:けれども|けども|けれど|けど|(?<=(?<!ない|[たる])な|[たるいすん])ので|のに(?=、)|(?:です|ます|ました|ません|でした|だ)(?:が|し|から))、?|(?<=${CLAUSE})、`,
      'g',
    ),
  },
  en: {
    join: ' ',
    weakFrom: 60,
    tail: 20,
    longFrom: 90,
    trustAfter: 25,
    forceFrom: 220,
    holdMax: 350,
    comma: ',',
    // Three dots mean the speaker is not finished. The second half: Whisper left out the full stop, but the next word starts a sentence.
    strong: new RegExp(
      `(?<!\\.|\\b(?:Mr|Mrs|Ms|Dr|vs|No|e\\.g|i\\.e))(?!\\.\\.)[.!?]+["”]?(?=\\s|$)|(?<=[a-z0-9])(?=\\s(?:${STARTERS})\\b)`,
      'g',
    ),
    weak: /,(?=\s)/g, // not the comma in 5,000
    long: new RegExp(
      `(?=\\s(?:because|but|while|although|unless|(?:and|so) (?:${SUBJECTS}))\\b)|(?<!\\b(?:in|of|on|at|for|to|by|with|from))(?=\\swhich\\b)`,
      'gi',
    ),
  },
}

/** @param {LanguageCode} language */
const rulesOf = (language) => RULES[language] ?? SPACED

/**
 * Splits text into complete parts and the unfinished rest. While someone is still speaking, the
 * very end is never trusted.
 * @param {string} text @param {LanguageCode} language @param {boolean} [speaking]
 */
export function split(text, language, speaking = false) {
  const { strong, weak, long, weakFrom, longFrom, tail } = rulesOf(language)
  /** Where a cut is allowed, and how long the part must be to use it. */
  const cuts = Array.from(text.matchAll(strong), (m) => ({ at: m.index + m[0].length, min: 0 }))
  const ends = cuts.map((cut) => cut.at)
  for (const [pattern, min] of /** @type {const} */ ([
    [weak, weakFrom],
    [long, longFrom],
  ])) {
    for (const m of text.matchAll(pattern)) {
      const at = m.index + m[0].length
      if (!ends.some((end) => end > at && end - at < tail)) cuts.push({ at, min }) // do not leave ", right?" alone
    }
  }
  cuts.sort((a, b) => a.at - b.at)
  const end = text.trimEnd().length
  /** @type {string[]} */
  const parts = []
  let from = 0
  for (const { at, min } of cuts) {
    if (at <= from || at - from < min || (speaking && at >= end)) continue
    parts.push(text.slice(from, at).trim())
    from = at
  }
  return { parts: parts.filter((p) => /\p{L}/u.test(p)), rest: text.slice(from).trim() }
}

const SKIP = /[\s。、！？!?.,「」…"”]/
/** @param {string} s */
const letters = (s) => [...s.toLowerCase()].filter((c) => !SKIP.test(c)).join('')

/**
 * Removes text that was already translated from the front of a newer recognition of the same
 * sound, which may differ slightly.
 * @param {string} text @param {string} done
 */
export function withoutDone(text, done) {
  const a = letters(done),
    chars = [...text]
  /** @type {number[]} */
  const at = []
  if (!a) return text
  chars.forEach((c, i) => {
    if (!SKIP.test(c)) at.push(i)
  })
  let row = Array.from({ length: at.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= at.length; j++)
      next[j] = Math.min(
        row[j] + 1,
        next[j - 1] + 1,
        row[j - 1] + (a[i - 1] === chars[at[j - 1]].toLowerCase() ? 0 : 1),
      )
    row = next
  }
  let end = row.indexOf(Math.min(...row))
  end = end ? at[end - 1] + 1 : 0
  while (end < chars.length && SKIP.test(chars[end])) end++
  return chars.slice(end).join('')
}

/** Follows one speaker. Each call returns the parts that are ready to translate; `held` is what is still open. */
export class LiveText {
  /** @param {LanguageCode} language */
  constructor(language) {
    this.language = language
    this.rules = rulesOf(language)
    this.held = ''
    this.preview = ''
    this.done = ''
    /** @type {string[]} */
    this.before = []
  }
  nextSegment() {
    this.done = ''
    this.before = []
  }
  /**
   * Puts the open sentence in front. Whisper starts every recording with a capital letter, which
   * must not look like a new sentence here.
   * @param {string} text
   */
  attach(text) {
    if (!this.held || !text) return this.held || text
    const open = this.held.replace(/[.…]+$/, '')
    return (
      open +
      this.rules.join +
      (this.language === 'en' ? text.replace(STARTS, (word) => word.toLowerCase()) : text)
    )
  }
  /**
   * The current sound recognised again while the speaker continues. Whisper often changes the last
   * words, so a part counts only when two recognitions agree or enough text follows it.
   * @param {string} text
   */
  speaking(text) {
    const { parts, rest } = split(this.attach(withoutDone(text, this.done)), this.language, true)
    let n = 0
    let after = letters([...parts, rest].join('')).length
    for (; n < parts.length; n++) {
      after -= letters(parts[n]).length
      if (letters(parts[n]) !== this.before[n] && after < this.rules.trustAfter) break
    }
    const ready = parts.slice(0, n)
    if (n) {
      this.done += withoutDone(ready.join(this.rules.join), this.held)
      this.held = ''
    }
    this.before = parts.slice(n).map(letters)
    this.preview = [...parts.slice(n), rest].join(this.rules.join).trim()
    return ready
  }
  /**
   * The speaker paused. With `midSpeech` the sound was cut at its length limit instead, so its
   * end means nothing.
   * @param {string} text
   */
  paused(text, midSpeech = false) {
    const { forceFrom, holdMax, comma } = this.rules
    if (midSpeech) text = text.replace(/[\s。、！？!?.,…]+$/, '') // Whisper ends every recording with a full stop
    const { parts, rest } = split(
      this.attach(withoutDone(text, this.done)),
      this.language,
      midSpeech,
    )
    this.nextSegment()
    this.held = rest
    if (rest.length > forceFrom) {
      const at = rest.lastIndexOf(comma) + 1
      if (at > forceFrom / 2) {
        parts.push(rest.slice(0, at))
        this.held = rest.slice(at).trim()
      } else if (rest.length > holdMax) parts.push(...this.quiet())
    }
    this.preview = this.held
    return parts
  }
  /** Nobody has spoken for a while: whatever is held is the end of the sentence. */
  quiet() {
    const s = this.held
    this.held = ''
    this.preview = ''
    return s ? [s] : []
  }
}
