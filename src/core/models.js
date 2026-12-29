/** @import { CatalogueModel, Model, ModelKind, ModelRole } from '../shared/types.js' */
import list from '../../models.json' with { type: 'json' }
import { isLanguage, isLocaleCode } from '../shared/languages.js'

/** The models the app offers, best first. They are recognised by SHA-256, never by file name. */
export const MODELS = /** @type {CatalogueModel[]} */ (list.models)

/** The file name a model gets when the app downloads it. @param {string} url */
export const fileNameOf = (url) => decodeURIComponent(new URL(url).pathname.split('/').at(-1) ?? '')

const KINDS = /** @type {Record<string, string[]>} */ ({
  speech: ['whisper', 'conformer'],
  translation: ['voxnexus', 'translategemma', 'chat'],
})
/** @param {unknown} value @returns {value is string} */
const isText = (value) => typeof value === 'string' && value.trim() !== '' && value.length < 2000
/** @param {unknown} value @returns {value is string} */
export const isAddress = (value) =>
  isText(value) && value.startsWith('https://') && URL.canParse(value)
/** @param {string} url */
function hasModelName(url) {
  try {
    return /^[^/\\.][^/\\]*\.(bin|gguf)$/.test(fileNameOf(url))
  } catch {
    return false // a % that means nothing
  }
}

/**
 * What is wrong with an entry of models.json, in words for the person who wrote it. The app also
 * checks a list from the internet with this, so it trusts nothing.
 * @param {any} entry @returns {string[]}
 */
export function mistakesIn(entry) {
  const { id, role, kind, name, licence, size, sha256, memory, url, page, prompt, about } =
    Object(entry)
  const { languages, recommend_lang: best } = Object(entry)
  const kinds = isText(role) && Object.hasOwn(KINDS, role) ? KINDS[role] : []
  /** @type {[boolean, string][]} */
  const rules = [
    [isText(id) && /^[a-z0-9.-]+$/.test(id), 'id: small letters, numbers, dots and dashes'],
    [kinds.length > 0, 'role: speech or translation'],
    [kinds.includes(kind), `kind: one of ${kinds.join(', ')}`],
    [isText(name) && isText(licence), 'name and licence are needed'],
    [Number.isInteger(size) && size > 1e6, 'size: in bytes'],
    [isText(sha256) && /^[0-9a-f]{64}$/.test(sha256), 'sha256: 64 letters and numbers'],
    [Number.isFinite(memory) && memory > 0 && memory < 100, 'memory: in GB'],
    [isAddress(page), 'page: a web address'],
    [
      url === undefined || (isAddress(url) && hasModelName(url)),
      'url: a web address that ends in a .bin or .gguf file',
    ],
    [
      prompt === undefined ||
        (isText(prompt) && prompt.includes('{target}') && prompt.includes('{text}')),
      'prompt: needs {target} and {text}',
    ],
    [
      best === undefined || (Array.isArray(best) && best.every(isLocaleCode)),
      'recommend_lang: a list of standard language codes (BCP 47), such as my or zh-Hant',
    ],
    [
      languages === undefined
        ? kind !== 'conformer'
        : role === 'speech' &&
          Array.isArray(languages) &&
          !!languages[0] &&
          languages.every(isLanguage),
      'languages: for a speech model that knows only some languages, their codes in src/shared/languages.js',
    ],
    [
      isText(about?.en) && !/todo/i.test(about.en) && Object.values(about).every(isText),
      'about.en: say why somebody would choose it',
    ],
  ]
  return rules.filter(([isRight]) => !isRight).map(([, message]) => message)
}

/** Two entries that cannot both be on the list. @param {CatalogueModel} a @param {CatalogueModel} b */
export const isTwin = (a, b) =>
  a.id === b.id ||
  a.sha256 === b.sha256 ||
  (!!a.url && !!b.url && fileNameOf(a.url) === fileNameOf(b.url))

/**
 * Reads a list from the internet. Entries that this version of the app cannot use are left out.
 * @param {any} data @returns {CatalogueModel[] | null} null when it is not enough to start with.
 */
export function readList(data) {
  /** @type {CatalogueModel[]} */
  const models = []
  for (const entry of Array.isArray(data?.models) ? data.models : []) {
    if (!mistakesIn(entry).length && !models.some((m) => isTwin(m, entry))) models.push(entry)
  }
  const isEnough = Object.keys(KINDS).every((role) => models.some((m) => m.role === role && m.url))
  return isEnough ? models : null
}

/**
 * A new list never takes away a model that somebody already has.
 * @param {CatalogueModel[]} next @param {CatalogueModel[]} current
 * @param {(string | null)[]} owned Ids of the models on this computer.
 */
export function keepOwned(next, current, owned) {
  const kept = current.filter(
    (m) => owned.includes(m.id) && !next.some((n) => n.sha256 === m.sha256),
  )
  return [...next.filter((n) => !kept.some((k) => isTwin(n, k))), ...kept]
}

/** Most speech models know every language in the menu, some know only a few. @param {{ languages?: string[] }} model @param {string} language */
export const knows = ({ languages }, language) => !languages || languages.includes(language)

/**
 * The model to use for a role. A chosen model that does not know the language waits until it is
 * needed again.
 * @param {Model[]} installed Best first. @param {ModelRole} role
 * @param {string} [chosen] Its file name. @param {string} [language] What people speak.
 */
export function pickModel(installed, role, chosen, language = '') {
  const options = installed.filter((m) => m.role === role && knows(m, language))
  return options.find((m) => m.file === chosen) ?? options[0] ?? null
}

/**
 * What to download for somebody who does not know which model to choose: the first one that leaves
 * most of the memory to other programs. Models that are recommended for the language go first.
 * @param {ModelRole} role @param {number} memory Memory of this computer in GB.
 * @param {string} [language] The spoken language for speech, the target for a translation.
 * @param {CatalogueModel[]} [models]
 * @returns {CatalogueModel | undefined}
 */
export function recommended(role, memory, language = '', models = MODELS) {
  const options = models.filter((m) => m.role === role && m.url && knows(m, language))
  const smallest = [...options].sort((a, b) => a.memory - b.memory)[0]
  const fits = options.filter((m) => m.memory * 4 <= memory)
  return fits.find((m) => m.recommend_lang?.includes(language)) ?? fits[0] ?? smallest
}

/**
 * The best model for a language, also when it needs an account. Nothing when nobody has recommended one.
 * @param {ModelRole} role @param {number} memory @param {string} language
 * @param {CatalogueModel[]} [models]
 */
export const bestFor = (role, memory, language, models = MODELS) =>
  models.find(
    (m) => m.role === role && m.memory * 4 <= memory && m.recommend_lang?.includes(language),
  )

/**
 * How to ask a translation model that is not on our list, judged by what its GGUF file says.
 * @param {{ architecture: string, name: string, template: string, parts: number }} about
 * @returns {ModelKind | null} null when it cannot translate, such as a model for pictures or search.
 */
export function kindOf({ architecture, name, template, parts }) {
  if (parts > 1) return null // one model in several files
  if (architecture === 't5gemma2') return /voxnexus/i.test(name) ? 'voxnexus' : null
  if (template.includes('[source_lang_code]')) return 'translategemma'
  return template ? 'chat' : null
}
