// Writes the addresses of settings.json into the landing page, every <a data-link="support">, and the
// newest version of releases.json that has an installer, every <small data-version>.
// GitHub runs this before it publishes site/.
import fs from 'node:fs'
import path from 'node:path'
import { LINKS } from '../src/core/links.js'
import { newerReleases } from '../src/core/releases.js'

const site = path.resolve(import.meta.dirname, '../site')
const releases = JSON.parse(fs.readFileSync(path.join(site, '../releases.json'), 'utf8'))
const [{ version }] = newerReleases(releases, '0.0.0', 'darwin-arm64')
for (const page of ['index.html', 'en/index.html']) {
  const file = path.join(site, page)
  const html = fs
    .readFileSync(file, 'utf8')
    .replace(/<a\b[^>]*\bdata-link="(\w+)"[^>]*>/g, (tag, name) => {
      if (!Object.hasOwn(LINKS, name)) throw new Error(`${page}: ${name} is not in settings.json`)
      const address = LINKS[/** @type {keyof typeof LINKS} */ (name)].replaceAll('&', '&amp;')
      return tag.replace(/href="[^"]*"/, () => `href="${address}"`)
    })
    .replace(/(<small data-version>)[^<]*/g, `$1${version}`)
  fs.writeFileSync(file, html)
}
