/** @import { Settings } from '../shared/types.js' */
import { isLanguage, isTarget } from '../shared/languages.js'

export const TEXT_SIZES = [18, 20, 22, 25, 28, 32, 38]
export const WIDTH = { min: 440, max: 1200 }

/** @type {Settings} */
export const DEFAULTS = {
  uiLanguage: 'en',
  language: 'en',
  target: 'my',
  speechModel: '',
  translationModel: '',
  source: 'system',
  microphoneId: '',
  textSize: 22,
  width: 760,
  showOriginal: true,
  place: null,
  checkUpdates: true,
  announced: '',
}

/**
 * Keeps every valid value and replaces the rest, so a damaged or older file never stops the app.
 * @param {unknown} data @param {Settings} [fallback]
 * @returns {Settings}
 */
export function parseSettings(data, fallback = DEFAULTS) {
  const d = /** @type {Record<string, any>} */ (data && typeof data === 'object' ? data : {})
  const p = d.place
  const placeIsValid =
    p &&
    Number.isFinite(p.x) &&
    Number.isFinite(p.y) &&
    (p.anchor === 'top' || p.anchor === 'bottom')
  return {
    uiLanguage: d.uiLanguage === 'my' || d.uiLanguage === 'en' ? d.uiLanguage : fallback.uiLanguage,
    language: isLanguage(d.language) ? d.language : fallback.language,
    target: isTarget(d.target) || d.target === 'none' ? d.target : fallback.target,
    speechModel: typeof d.speechModel === 'string' ? d.speechModel : fallback.speechModel,
    translationModel:
      typeof d.translationModel === 'string' ? d.translationModel : fallback.translationModel,
    source: d.source === 'system' || d.source === 'microphone' ? d.source : fallback.source,
    microphoneId: typeof d.microphoneId === 'string' ? d.microphoneId : fallback.microphoneId,
    textSize: TEXT_SIZES.includes(d.textSize) ? d.textSize : fallback.textSize,
    width: Number.isFinite(d.width)
      ? Math.round(Math.max(WIDTH.min, Math.min(WIDTH.max, d.width)))
      : fallback.width,
    showOriginal: typeof d.showOriginal === 'boolean' ? d.showOriginal : fallback.showOriginal,
    place: placeIsValid ? { x: p.x, y: p.y, anchor: p.anchor } : fallback.place,
    checkUpdates: typeof d.checkUpdates === 'boolean' ? d.checkUpdates : fallback.checkUpdates,
    announced: typeof d.announced === 'string' ? d.announced : fallback.announced,
  }
}
