/** @import { UiLanguage } from '../shared/strings.js' */
import { LANGUAGES, TARGETS } from '../shared/languages.js'
import { STRINGS, languageList } from '../shared/strings.js'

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

/** Fills every element that has data-t="key" with that text. @param {UiLanguage} language */
export function translatePage(language) {
  document.documentElement.lang = language
  const t = /** @type {Record<string, string>} */ (STRINGS[language])
  for (const element of document.querySelectorAll('[data-t]')) {
    element.textContent = t[/** @type {HTMLElement} */ (element).dataset.t ?? '']
  }
}

/** @param {string} id @param {string} text */
export function label(id, text) {
  $(id).title = text
  $(id).ariaLabel = text
}

/** @param {HTMLSelectElement} spoken @param {HTMLSelectElement} target @param {UiLanguage} uiLanguage */
export function fillLanguages(spoken, target, uiLanguage) {
  const options = (/** @type {{ code: string, name: string }[]} */ list) =>
    list.map(({ code, name }) => new Option(name, code))
  spoken.replaceChildren(...options(languageList(LANGUAGES, uiLanguage)))
  target.replaceChildren(
    new Option(STRINGS[uiLanguage].captionsOnly, 'none'),
    make('hr'),
    ...options(languageList(TARGETS, uiLanguage)),
  )
}
