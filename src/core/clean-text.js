// Whisper returns text for every sound, even when nobody spoke, and sometimes gets stuck repeating itself.

const INVENTED =
  /^(ご視聴ありがとうございま(した|す)|(thanks|thank you) (so much )?for watching)[。.!！\s]*$/i
const TOO_SHORT_TO_SAY_IT = 1.5 * 16000

/** Three or more repeats of a short phrase, or two of a long one. Needs a letter, so 1000000 survives. */
const REPEATS = [/(.{2,60}?)(?:[\s、,]*\1){2,}/gu, /(.{12,}?)[\s、,]*\1/gu]

/**
 * Returns null when there is nothing worth translating.
 * @param {string} text @param {number} samples Length of the sound, at 16 kHz.
 */
export function cleanText(text, samples) {
  let clean = text.trim()
  if (!/\p{L}/u.test(clean)) return null // noise comes back as "."
  if (samples < TOO_SHORT_TO_SAY_IT && INVENTED.test(clean)) return null
  for (const pattern of REPEATS) {
    clean = clean.replace(pattern, (all, once) => (/\p{L}/u.test(once) ? once : all))
  }
  return clean
}
