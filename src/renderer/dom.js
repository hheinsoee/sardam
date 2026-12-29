/** @import { AppState } from '../shared/types.js' */
import { LANGUAGES, TARGETS, languageList } from '../shared/languages.js'

const RIGHT_TO_LEFT = ['ar', 'fa', 'he', 'ur']

/** @param {ParentNode} parent @param {string} selector @returns {HTMLElement} */
export function inside(parent, selector) {
  const element = parent.querySelector(selector)
  if (!(element instanceof HTMLElement)) throw new Error(`${selector} is missing`)
  return element
}

/** @param {string} id */
export const $ = (id) => inside(document, `#${id}`)

/** @template {keyof HTMLElementTagNameMap} T @param {T} tag @param {string} [className] @param {string} [text] */
export function make(tag, className = '', text = '') {
  const element = document.createElement(tag)
  element.className = className
  element.textContent = text
  return element
}

let shown = ''
/** Whether the texts are not those of the last call. Filling a menu closes it, so do it only then. @param {AppState} state */
export function isNewLocale({ settings, locale }) {
  const before = shown
  shown = settings.uiLanguage + JSON.stringify(locale)
  return shown !== before
}

/** Fills every element that has data-t="key" with that text. @param {AppState} state */
export function translatePage({ settings: { uiLanguage }, locale }) {
  document.documentElement.lang = uiLanguage
  document.documentElement.dir = RIGHT_TO_LEFT.includes(uiLanguage) ? 'rtl' : 'ltr'
  const t = /** @type {Record<string, string>} */ (locale.texts)
  for (const element of document.querySelectorAll('[data-t]')) {
    element.textContent = t[/** @type {HTMLElement} */ (element).dataset.t ?? '']
  }
}

/** @param {string} id @param {string} text */
export function label(id, text) {
  $(id).title = text
  $(id).ariaLabel = text
}

/** @param {HTMLSelectElement} spoken @param {HTMLSelectElement} target @param {AppState} state */
export function fillLanguages(spoken, target, state) {
  const options = (/** @type {{ code: string, name: string }[]} */ list) =>
    list.map(({ code, name }) => new Option(name, code))
  spoken.replaceChildren(...options(languageList(LANGUAGES, state)))
  target.replaceChildren(
    new Option(state.locale.texts.captionsOnly, 'none'),
    make('hr'),
    ...options(languageList(TARGETS, state)),
  )
}
