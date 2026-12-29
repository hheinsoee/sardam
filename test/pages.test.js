import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { ENGLISH } from '../src/core/locales.js'
import { DRAWINGS } from '../src/renderer/icons.js'
import { LINKS } from '../src/shared/links.js'

test('every icon, text and link that a page asks for exists', () => {
  for (const page of ['main', 'subtitles']) {
    const html = fs.readFileSync(`src/renderer/${page}.html`, 'utf8')
    const code = fs.readFileSync(`src/renderer/${page}.js`, 'utf8')
    const names = (/** @type {string} */ kind) =>
      [...html.matchAll(new RegExp(`data-${kind}="([^"]+)"`, 'g'))].map((found) => found[1])
    for (const name of names('icon')) assert.ok(name in DRAWINGS, `icon ${name}`)
    for (const name of names('t')) assert.ok(name in ENGLISH.texts, `text ${name}`)
    for (const name of names('link')) assert.ok(name in LINKS, `link ${name}`)
    for (const [, id] of code.matchAll(/\$\('([\w-]+)'\)/g)) {
      assert.ok(html.includes(`id="${id}"`), `${page}: element ${id}`)
    }
  }
})
