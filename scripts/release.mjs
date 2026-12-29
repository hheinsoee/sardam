// Prepares a release after `pnpm pack:installer`: writes the size and SHA-256 of the installer into
// releases.json and prints the text for the release page on GitHub. The steps are in AGENTS.md.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import * as prettier from 'prettier'
import { INSTALLERS, isRelease } from '../src/core/releases.js'

const root = path.resolve(import.meta.dirname, '..')
const list = path.join(root, 'releases.json')
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const content = JSON.parse(fs.readFileSync(list, 'utf8'))
const release = content.releases.find((/** @type {any} */ r) => r.version === version)
if (!release) throw new Error(`Write what changed in ${version} in releases.json first.`)

release.files = {}
for (const [computer, name] of Object.entries(INSTALLERS)) {
  const file = path.join(root, 'dist', name)
  if (!fs.existsSync(file)) continue
  const data = fs.readFileSync(file)
  const sha256 = crypto.createHash('sha256').update(data).digest('hex')
  release.files[computer] = { size: data.length, sha256 }
}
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
  .join('\n')}`)
