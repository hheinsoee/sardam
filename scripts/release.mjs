// Prepares a release after `pnpm pack:installer`: makes the small file for people who have the version
// before, writes sizes and SHA-256 into releases.json, and prints the text for the release page on
// GitHub. The steps are in AGENTS.md.
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import * as prettier from 'prettier'
import { INSTALLERS, isNewer, isRelease, patchName } from '../src/core/releases.js'
import { download, sha256 as hashOf } from '../src/main/download.js'
import { patchApp } from '../src/main/replace-app.js'
import { contents, makePatch } from './patch.mjs'

const root = path.resolve(import.meta.dirname, '..')
const list = path.join(root, 'releases.json')
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const content = JSON.parse(fs.readFileSync(list, 'utf8'))
const release = content.releases.find((/** @type {any} */ r) => r.version === version)
if (!release) throw new Error(`Write what changed in ${version} in releases.json first.`)

release.files = {}
/** @type {string[]} */
const patches = []
for (const [computer, name] of Object.entries(INSTALLERS)) {
  const file = path.join(root, 'dist', name)
  if (!fs.existsSync(file)) continue
  const data = fs.readFileSync(file)
  const sha256 = crypto.createHash('sha256').update(data).digest('hex')
  release.files[computer] = { size: data.length, sha256 }
}
if (process.platform === 'darwin') await addPatch('darwin-arm64')
if (!Object.keys(release.files).length) throw new Error('Run pnpm pack:installer first.')
if (!isRelease(release))
  throw new Error(`The entry for ${version} in releases.json is not complete.`)
// In the style that `pnpm check` wants.
const style = await prettier.resolveConfig(list)
fs.writeFileSync(list, await prettier.format(JSON.stringify(content), { ...style, filepath: list }))

const points = (/** @type {string[]} */ texts) => texts.map((t) => `- ${t}`).join('\n')
const { en, my } = release.changes
console.log(`**What is new**

${points(en)}
${my ? `\n**ဘာတွေ ပြောင်းလဲ**\n\n${points(my)}\n` : ''}
**Install on a Mac** with an Apple chip (M1 or newer) and macOS 14.2 or later

1. Open \`SarDam-mac-arm64.dmg\` and drag SarDam into Applications.
2. Open SarDam. macOS blocks it the first time, because it has no paid Apple certificate yet. Go to **System Settings → Privacy & Security** and press **Open Anyway**.
3. Press the download button in the app to get the models, about 2 GB.

**ထည့်နည်း**

1. \`SarDam-mac-arm64.dmg\` ကို ဖွင့်ပြီး SarDam ကို Applications ထဲ ဆွဲထည့်ပါ။
2. SarDam ကို ဖွင့်ပါ။ ပထမဆုံးအကြိမ်မှာ macOS က ပိတ်ထားပါလိမ့်မယ်။ **System Settings → Privacy & Security** မှာ **Open Anyway** ကို နှိပ်ပါ။
3. App ထဲက download ခလုတ်ကို နှိပ်ပြီး model တွေ ယူပါ။ 2 GB လောက် ရှိပါတယ်။

SHA-256:
${Object.entries(release.files)
  .map(([computer, file]) => `- ${INSTALLERS[computer]}: \`${file.sha256}\``)
  .join(
    '\n',
  )}${patches.length ? `\n\nThe Update button uses ${patches.join(', ')}. You do not need it.` : ''}`)

/** Makes the file with what changed since the version before, and tries it. @param {string} computer */
async function addPatch(computer) {
  const files = release.files[computer]
  const previous = content.releases.find(
    (/** @type {any} */ r) => r.files?.[computer] && isNewer(version, r.version),
  )
  if (!files || !previous) return
  const { size, sha256 } = previous.files[computer]
  const dmg = path.join(root, `dist/previous/SarDam-${previous.version}.dmg`)
  if ((await hashOf(dmg).catch(() => '')) !== sha256) {
    console.error(`downloading ${previous.version} to compare with it`)
    const url = `https://github.com/hheinsoee/sardam/releases/download/v${previous.version}/${INSTALLERS[computer]}`
    const { signal } = new AbortController()
    await download({ url, file: dmg, size, sha256, signal, onProgress: () => {} })
  }
  const work = fs.mkdtempSync(path.join(root, 'dist/patch-'))
  const [old, next] = [dmg, path.join(root, 'dist', INSTALLERS[computer])].map((image, i) => {
    const disk = path.join(work, String(i))
    fs.mkdirSync(disk)
    execFileSync('/usr/bin/hdiutil', ['attach', image, '-quiet', '-nobrowse', '-readonly', '-mountpoint', disk]) // prettier-ignore
    return path.join(disk, 'SarDam.app')
  })
  try {
    const name = patchName(computer, previous.version)
    const file = path.join(root, 'dist', name)
    if (!makePatch(old, next, file) || fs.statSync(file).size > files.size / 2) {
      fs.rmSync(file, { force: true })
      return console.error(`no small file: too much changed since ${previous.version}`)
    }
    const made = path.join(work, 'SarDam.app')
    await patchApp(old, [file], made)
    const [wanted, got] = [contents(next), contents(made)]
    if (wanted.size !== got.size || [...wanted].some(([at, what]) => got.get(at) !== what))
      throw new Error(`${name} does not make the same app as the installer.`)
    files.patch = {
      from: previous.version,
      size: fs.statSync(file).size,
      sha256: await hashOf(file),
    }
    patches.push(`\`${name}\``)
    console.error(`${name}: ${files.patch.size} bytes, tried`)
  } finally {
    for (const app of [old, next])
      execFileSync('/usr/bin/hdiutil', ['detach', path.dirname(app), '-quiet', '-force'])
    fs.rmSync(work, { recursive: true, force: true })
  }
}
