// For people who want to add a model to models.json. See CONTRIBUTING.md.
//   pnpm model:add <link to a .gguf or .bin file on Hugging Face>
//   pnpm model:try <id> [from] [to]
/** @import { LanguageCode, TargetCode } from '../src/shared/languages.js' */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { MODELS, fileNameOf, kindOf } from '../src/core/models.js'
import { download } from '../src/main/download.js'
import { ChatTranslationEngine, TranslationEngine } from '../src/main/engines.js'
import { readGguf } from '../src/main/gguf.js'
import { isLanguage, isTarget } from '../src/shared/languages.js'

const root = path.resolve(import.meta.dirname, '..')
const list = path.join(root, 'models.json')
const SENTENCES = [
  'Good morning. Can everybody hear me?',
  'We are not going to change the price this month.',
  "Can you check it and get back to me by three o'clock?",
  'The water boils faster if you put the lid on.',
  'If it rains tomorrow, the lesson moves from the garden to room 12.',
]

/** @param {string | undefined} link */
async function add(link) {
  const match = link?.match(/^https:\/\/huggingface\.co\/([^/]+\/[^/]+)\/(?:blob|resolve)\/([^?]+)/)
  if (!match)
    throw new Error('Give the link of one file on huggingface.co, ending in .gguf or .bin.')
  const [, repository, file] = match
  const page = `https://huggingface.co/${repository}`
  const url = `${page}/resolve/${file}`
  if (MODELS.some((m) => m.url === url)) throw new Error('This model is already in models.json.')

  const answer = await fetch(`https://huggingface.co/api/models/${repository}?blobs=true`)
  if (!answer.ok) throw new Error(`Hugging Face answered ${answer.status} for ${page}`)
  const about = await answer.json()
  const name = decodeURIComponent(file.split('/').slice(1).join('/'))
  const entry = about.siblings?.find(
    (/** @type {{ rfilename: string }} */ s) => s.rfilename === name,
  )
  if (!entry?.lfs) throw new Error(`${name} was not found in ${page}`)
  const { size, sha256 } = entry.lfs
  const isSpeech = name.endsWith('.bin')
  const isLocked = !!about.gated
  const kind = isSpeech ? 'whisper' : isLocked ? 'chat' : kindOf(await readStart(url))
  if (!kind) throw new Error('This model cannot translate, or it is split into several files.')

  const id = path
    .basename(name, path.extname(name))
    .toLowerCase()
    .replace(/[^a-z0-9.-]+/g, '-')
  const model = {
    id,
    role: isSpeech ? 'speech' : 'translation',
    kind,
    name: path.basename(name, path.extname(name)),
    licence: about.cardData?.license_name ?? about.cardData?.license ?? 'TODO',
    size,
    sha256,
    memory: Math.ceil((size / 1e9) * 13) / 10,
    ...(!isLocked && { url }),
    page,
    recommend_lang: [],
    about: { en: 'TODO: say why somebody would choose this model.' },
  }
  const content = JSON.parse(fs.readFileSync(list, 'utf8'))
  content.models.push(model)
  fs.writeFileSync(list, `${JSON.stringify(content, null, 2)}\n`)
  console.log(`Added ${id} to models.json. Next:
- check the name and the licence, and write "about"
- put the languages you tried and liked in "recommend_lang"
- pnpm model:try ${id} en my`)
  if (isLocked) console.log('- people must accept something on its page first, so it has no "url"')
}

/** Reads the first part of a file on the internet, which says what kind of model it is. @param {string} url */
async function readStart(url) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'model-')), 'start.gguf')
  try {
    const start = await fetch(url, { headers: { Range: 'bytes=0-29999999' } })
    if (start.status !== 206) throw new Error(`Hugging Face answered ${start.status} for ${url}`)
    fs.writeFileSync(file, Buffer.from(await start.arrayBuffer()))
    return await readGguf(file)
  } finally {
    fs.rmSync(path.dirname(file), { recursive: true })
  }
}

/** @param {string | undefined} id @param {string} from @param {string} to */
async function tryIt(id, from = 'en', to = 'my') {
  const model = MODELS.find((m) => m.id === id)
  if (model?.role !== 'translation') {
    const ids = MODELS.filter((m) => m.role === 'translation').map((m) => m.id)
    throw new Error(`Choose one of: ${ids.join(', ')}`)
  }
  if (!isLanguage(from) || !isTarget(to))
    throw new Error('Unknown language. See src/shared/languages.js')
  const { url, page, size, sha256, kind, prompt } = model
  const known = url ? fileNameOf(url) : fs.readdirSync(path.join(root, 'models')).find((f) => fs.statSync(path.join(root, 'models', f)).size === size) // prettier-ignore
  if (!known) throw new Error(`Download the file from ${page} into the folder models/ first.`)
  const file = path.join(root, 'models', known)
  if (url && !fs.existsSync(file)) {
    const onProgress = (/** @type {number} */ received) =>
      process.stdout.write(`\r${Math.round(received / 1e6)} / ${Math.round(size / 1e6)} MB `)
    await download({ url, file, size, sha256, signal: new AbortController().signal, onProgress })
    console.log()
  }
  const program = (/** @type {string} */ name) =>
    path.join(root, 'resources', 'engines', `${process.platform}-${process.arch}`, name)
  const engine =
    kind === 'voxnexus'
      ? new TranslationEngine({ program: program('voxnexus-mt-cli'), model: file })
      : new ChatTranslationEngine({ program: program('llama-server'), model: file, kind, prompt })
  try {
    await engine.translate('OK.', from, to) // loads the model
    for (const sentence of SENTENCES) {
      const start = performance.now()
      const translation = await engine.translate(sentence, from, to)
      const seconds = ((performance.now() - start) / 1000).toFixed(2)
      console.log(`\n${sentence}\n${translation}\n${seconds} s`)
    }
  } finally {
    engine.stop()
  }
}

const [command, ...rest] = process.argv.slice(2)
try {
  if (command === 'add') await add(rest[0])
  else if (command === 'try') await tryIt(rest[0], rest[1], rest[2])
  else throw new Error('Use: pnpm model:add <link>  or  pnpm model:try <id> [from] [to]')
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
