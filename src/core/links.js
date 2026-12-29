import ours from '../../settings.json' with { type: 'json' }
import { isAddress } from './models.js'

/** @typedef {typeof ours.links} Links */

/** The only web pages the buttons can open. Pages send a name, never an address. @type {Links} */
export const LINKS = ours.links

/**
 * The addresses in a newer settings.json. It comes from the internet, so a missing or wrong address
 * stays the one that came with the app, and unknown names are ignored.
 * @param {any} data @returns {Links}
 */
export function readLinks(data) {
  const links = { ...LINKS }
  for (const name of /** @type {(keyof Links)[]} */ (Object.keys(LINKS))) {
    const address = data?.links?.[name]
    if (isAddress(address)) links[name] = address
  }
  return links
}
