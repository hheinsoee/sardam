/** @import { Line } from '../shared/types.js' */

/** @param {number} at */
export const clock = (at) => {
  const d = new Date(at)
  return [d.getHours(), d.getMinutes(), d.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
}

/** @param {number} at */
export const day = (at) => {
  const d = new Date(at)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** The text file people get from Save. @param {Line[]} lines */
export function toText(lines) {
  if (!lines.length) return ''
  const rows = lines.map((l) =>
    [`[${clock(l.at)}]`, l.translation, l.original].filter(Boolean).join('\n'),
  )
  return `${day(lines[0].at)}\n\n${rows.join('\n\n')}\n`
}
