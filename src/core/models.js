/** @import { CatalogueModel, ModelKind, ModelRole } from '../shared/types.js' */
import list from '../../models.json' with { type: 'json' }

/** The models the app offers, best first. They are recognised by SHA-256, never by file name. */
export const MODELS = /** @type {CatalogueModel[]} */ (list.models)

/** The file name a model gets when the app downloads it. @param {string} url */
export const fileNameOf = (url) => decodeURIComponent(new URL(url).pathname.split('/').at(-1) ?? '')

/**
 * What to download for somebody who does not know which model to choose: the first one that leaves
 * most of the memory to other programs.
 * @param {ModelRole} role @param {number} memory Memory of this computer in GB.
 * @param {CatalogueModel[]} [models]
 */
export function recommended(role, memory, models = MODELS) {
  const options = models.filter((m) => m.role === role && m.url)
  const smallest = [...options].sort((a, b) => a.memory - b.memory)[0]
  return options.find((m) => m.memory * 4 <= memory) ?? smallest
}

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
