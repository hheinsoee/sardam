import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import settings from '../settings.json' with { type: 'json' }
import { LINKS, readLinks } from '../src/core/links.js'
import { ENGLISH } from '../src/core/locales.js'
import { isAddress } from '../src/core/models.js'
import { DRAWINGS } from '../src/renderer/icons.js'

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

test('settings.json: addresses can change, but not into nonsense', () => {
  for (const [name, address] of Object.entries(settings.links)) assert.ok(isAddress(address), name)
  const links = {
    support: 'https://example.com/support',
    website: 'http://example.com',
    releases: 'file:///Applications',
    repository: 5,
    unknown: 'https://example.com',
  }
  assert.deepEqual(readLinks({ links }), { ...LINKS, support: links.support })
  for (const data of [null, [], 'x', { links: null }]) assert.deepEqual(readLinks(data), LINKS)
})
