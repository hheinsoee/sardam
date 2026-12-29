/** @import { Locale, Texts } from '../shared/types.js' */
import en from '../../locales/en.json' with { type: 'json' }
import { isLocaleCode } from '../shared/languages.js'

/** English, which also fills the gaps in every other language. @type {Locale} */
export const ENGLISH = en

/** @param {any} value @param {(key: string) => boolean} isKnown */
const textsIn = (value, isKnown) =>
  Object.fromEntries(
    Object.entries(Object(value)).filter(
      ([key, text]) =>
        isKnown(key) && typeof text === 'string' && text.trim() && text.length < 2000,
    ),
  )

/**
 * Reads a file of locales/. It may come from the internet or be older than this version, so what is
 * missing or wrong is shown in English.
 * @param {any} data @returns {Locale | null}
 */
export function readLocale(data) {
  const texts = textsIn(data?.texts, (key) => Object.hasOwn(en.texts, key))
  if (typeof data?.name !== 'string' || !data.name.trim() || data.name.length > 60) return null
  if (!Object.keys(texts).length) return null
  return {
    name: data.name,
    texts: /** @type {Texts} */ ({ ...en.texts, ...texts }),
    languages: /** @type {Record<string, string>} */ (textsIn(data.languages, isLocaleCode)),
  }
}

/**
 * The language for somebody who has not chosen one: the first language of the system, when we have it.
 * @param {string | undefined} tag Such as my-MM or zh-Hant-TW. @param {Iterable<string>} codes
 */
export function localeFor(tag, codes) {
  const have = new Set(codes)
  const parts = (tag ?? '').split('-')
  while (parts.length && !have.has(parts.join('-'))) parts.pop()
  return parts.join('-') || 'en'
}
