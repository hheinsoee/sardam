/** @import { Locale } from './types.js' */
/** @typedef {keyof typeof LANGUAGES} LanguageCode */
/** @typedef {keyof typeof TARGETS} TargetCode */

// Every language that both Whisper and VoxNexus know, with the code VoxNexus uses for it.
const SHARED = {
  ar: 'arb_Arab',
  bn: 'ben_Beng',
  cs: 'ces_Latn',
  de: 'deu_Latn',
  en: 'eng_Latn',
  es: 'spa_Latn',
  fa: 'pes_Arab',
  fr: 'fra_Latn',
  gu: 'guj_Gujr',
  he: 'heb_Hebr',
  hi: 'hin_Deva',
  id: 'ind_Latn',
  it: 'ita_Latn',
  ja: 'jpn_Jpan',
  km: 'khm_Khmr',
  ko: 'kor_Hang',
  mr: 'mar_Deva',
  ms: 'zsm_Latn',
  my: 'mya_Mymr',
  nl: 'nld_Latn',
  pl: 'pol_Latn',
  pt: 'por_Latn',
  ru: 'rus_Cyrl',
  ta: 'tam_Taml',
  te: 'tel_Telu',
  th: 'tha_Thai',
  tl: 'tgl_Latn',
  tr: 'tur_Latn',
  uk: 'ukr_Cyrl',
  ur: 'urd_Arab',
  vi: 'vie_Latn',
}
/** The languages people can speak in. An unknown code crashes whisper-server, so always go through this table. */
export const LANGUAGES = { ...SHARED, zh: 'zho_Hans' }
/** The languages to translate into. Chinese is one language to hear and two to write. */
export const TARGETS = { ...SHARED, 'zh-Hans': 'zho_Hans', 'zh-Hant': 'zho_Hant' }

/** @param {unknown} value @returns {value is LanguageCode} */
export const isLanguage = (value) => typeof value === 'string' && Object.hasOwn(LANGUAGES, value)
/** @param {unknown} value @returns {value is TargetCode} */
export const isTarget = (value) => typeof value === 'string' && Object.hasOwn(TARGETS, value)

/** Standard codes only (BCP 47), such as my, pt-BR or zh-Hant. @param {unknown} code @returns {code is string} */
export function isLocaleCode(code) {
  if (typeof code !== 'string' || !/^[a-z]{2,3}(-|$)/.test(code)) return false
  try {
    // The standard writes tl as fil. Whisper knows it as tl, so both are fine.
    return isTarget(code) || Intl.getCanonicalLocales(code)[0] === code
  } catch {
    return false
  }
}

/** The name of a language, in the language of the app. @param {string} code @param {{ settings: { uiLanguage: string }, locale: Locale }} state */
export const languageName = (code, { settings, locale }) =>
  locale.languages[code] ??
  new Intl.DisplayNames([settings.uiLanguage, 'en'], { type: 'language' }).of(code) ??
  code

/**
 * The languages for a menu, in alphabetical order.
 * @template {LanguageCode | TargetCode} T
 * @param {Record<T, unknown>} table @param {{ settings: { uiLanguage: string }, locale: Locale }} state
 */
export const languageList = (table, state) =>
  /** @type {T[]} */ (Object.keys(table))
    .map((code) => ({ code, name: languageName(code, state) }))
    .sort((a, b) => a.name.localeCompare(b.name, state.settings.uiLanguage))

/** What goes between two pieces of text. @param {LanguageCode} code */
export const joinerOf = (code) => (code === 'ja' || code === 'zh' ? '' : ' ')

/**
 * False for captions only, and when both sides are the same language.
 * @param {LanguageCode} from @param {TargetCode | 'none'} to @returns {to is TargetCode}
 */
export const needsTranslation = (from, to) => to !== 'none' && to.split('-')[0] !== from

/**
 * Most speech models know every language in the menu, some know only a few, and some write nonsense
 * for a language they claim to know.
 * @param {{ languages?: string[], avoid_lang?: string[] }} model @param {string} language
 */
export const knows = ({ languages, avoid_lang: bad }, language) =>
  (!languages || languages.includes(language)) && !bad?.includes(language)
