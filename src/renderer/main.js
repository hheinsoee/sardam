/** @import { LINKS } from '../shared/links.js' */
/** @import { AppState, Line, MainBridge, ModelProblem, ModelRole } from '../shared/types.js' */
import { clock } from '../core/transcript.js'
import { isLanguage, isTarget } from '../shared/languages.js'
import { STRINGS } from '../shared/strings.js'
import { $, fillLanguages, inside, make, translatePage } from './dom.js'

const bridge = /** @type {MainBridge} */ (/** @type {unknown} */ (window.bridge))
const transcript = $('transcript')
const source = /** @type {HTMLSelectElement} */ ($('source'))
const language = /** @type {HTMLSelectElement} */ ($('language'))
const target = /** @type {HTMLSelectElement} */ ($('target'))
const toggle = /** @type {HTMLButtonElement} */ ($('toggle'))
const save = /** @type {HTMLButtonElement} */ ($('save'))
const clear = /** @type {HTMLButtonElement} */ ($('clear'))

let state = await bridge.state()
/** Whether the models page is open. It opens by itself while a model is missing. */
let showModels = false
/** The file somebody just chose, when it cannot be used. @type {{ file: string, problem: ModelProblem } | null} */
let refused = null
/** The language of the menus. @type {AppState['settings']['uiLanguage'] | null} */
let menusIn = null
const text = () => STRINGS[state.settings.uiLanguage]

/** @param {Line} line */
function addLine({ at, original, language: spoken, target: to, translation }) {
  const atEnd = transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight < 80
  const row = make('li')
  const words = make('div')
  const main = make('div', 'text', translation ?? original)
  main.lang = translation && to ? to : spoken
  words.append(main)
  if (to) words.append(make('div', 'src', translation ? original : text().notTranslated))
  for (const part of words.children) /** @type {HTMLElement} */ (part).dir = 'auto'
  row.append(make('time', '', clock(at)), words)
  $('lines').append(row)
  if (atEnd) transcript.scrollTop = transcript.scrollHeight
}

function showCount() {
  const isEmpty = !$('lines').children.length
  $('empty').hidden = !isEmpty
  save.disabled = clear.disabled = isEmpty
}

/** Microphone names are hidden by the system until the permission is given. */
async function listSources() {
  const t = text()
  const { source: chosen, microphoneId } = state.settings
  const devices = (await navigator.mediaDevices.enumerateDevices()).filter(
    (d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default' && d.label,
  )
  source.replaceChildren(new Option(t.sourceSystem, 'system'), new Option(t.sourceMicrophone, ''))
  for (const { label, deviceId } of devices) source.append(new Option(label, deviceId))
  source.value = chosen === 'system' ? 'system' : microphoneId
  if (source.selectedIndex < 0) source.value = '' // that microphone is not connected
}

/** @param {number} bytes */
const size = (bytes) =>
  bytes < 1e9 ? `${Math.round(bytes / 1e6)} MB` : `${(bytes / 1e9).toFixed(1)} GB`
/** @param {string} id */
const isRunning = (id) => {
  const download = state.models.downloads[id]
  return !!download && !download.problem
}

/** The models of our list, then the ones somebody added. @param {ModelRole} role */
function drawModels(role) {
  const { catalogue, installed, ready, downloads, recommended } = state.models
  const t = text()
  const listed = catalogue.filter((m) => m.role === role)
  const own = installed.filter((m) => m.role === role && !m.id)
  const list = $(role)
  // Rows stay the same elements, so a click is never lost while a download reports its progress.
  while (list.children.length > listed.length + own.length) list.lastElementChild?.remove()
  while (list.children.length < listed.length + own.length) list.append(modelRow())

  /** @param {number} index @param {{ name: string, about: string, facts: string, problem?: boolean, mark?: string, progress?: number }} show @param {string | null} action @param {() => void} [onclick] */
  function fill(index, show, action, onclick) {
    const row = /** @type {HTMLElement} */ (list.children[index])
    row.classList.toggle('failed', !!show.problem)
    row.classList.toggle('used', show.mark === t.inUse)
    inside(row, '.name').textContent = show.name
    inside(row, '.about').textContent = show.about
    inside(row, '.facts').textContent = show.facts
    inside(row, '.mark').textContent = show.mark ?? ''
    const bar = /** @type {HTMLProgressElement} */ (inside(row, 'progress'))
    bar.hidden = show.progress === undefined
    bar.value = show.progress ?? 0
    const button = /** @type {HTMLButtonElement} */ (inside(row, 'button'))
    button.hidden = !action
    button.textContent = action
    button.onclick = onclick ?? null
  }
  const use = (/** @type {string} */ file) => () =>
    bridge.change(role === 'speech' ? { speechModel: file } : { translationModel: file })

  for (const [index, { id, url, name, about, licence, ...model }] of listed.entries()) {
    const show = {
      name,
      about: about[state.settings.uiLanguage] ?? about.en,
      facts: `${size(model.size)} · ${licence}`,
    }
    const file = installed.find((m) => m.id === id)?.file
    const download = downloads[id]
    // It helps people who have nothing yet. Later it would only raise doubts about their choice.
    inside(list.children[index], '.tag').hidden = !!ready[role] || recommended[role] !== id
    if (ready[role]?.id === id) fill(index, { ...show, mark: t.inUse }, null)
    else if (file) fill(index, show, t.use, use(file))
    else if (!url) fill(index, show, t.openPage, () => bridge.openModelPage(id))
    else if (!download) fill(index, show, t.download, () => bridge.download([id]))
    else if (download.problem) {
      const problem = { ...show, facts: t[download.problem], problem: true }
      fill(index, problem, t.download, () => bridge.download([id]))
    } else {
      const mark = `${Math.round(download.received / 1e6)} / ${Math.round(download.size / 1e6)} MB`
      const progress = download.received / download.size
      fill(index, { ...show, mark, progress }, t.stopDownload, () => bridge.stopDownload(id))
    }
  }
  for (const [index, { name, file, size: bytes }] of own.entries()) {
    const at = listed.length + index
    const isUsed = ready[role]?.file === file
    inside(list.children[at], '.tag').hidden = true
    const show = { name, about: t.own, facts: `${size(bytes)} · ${file}` }
    if (isUsed) fill(at, { ...show, mark: t.inUse }, null)
    else fill(at, show, t.use, use(file))
  }
}

function modelRow() {
  const row = make('li')
  const words = make('div')
  const title = make('h3')
  const tag = make('span', 'tag')
  tag.dataset.t = 'recommended'
  tag.textContent = text().recommended
  title.append(make('span', 'name'), tag)
  words.append(title, make('p', 'about'), make('p', 'facts'), make('progress'))
  row.append(words, make('span', 'mark'), make('button'))
  return row
}

function draw() {
  const t = text()
  const { models, listening, settings, engines } = state
  const isMissing = engines === 'waiting for models'
  const isSetup = isMissing || showModels
  translatePage(settings.uiLanguage)
  document.body.classList.toggle('on', listening)
  toggle.textContent = listening ? t.stop : t.start
  toggle.disabled = engines !== 'ready'
  // Filling a menu closes it, and this runs often while a model is downloading.
  if (menusIn !== settings.uiLanguage) fillLanguages(language, target, settings.uiLanguage)
  menusIn = settings.uiLanguage
  language.value = settings.language
  target.value = settings.target
  $('setup').hidden = !isSetup
  transcript.hidden = isSetup
  $('models-toggle').hidden = isMissing
  $('models-toggle').textContent = isSetup ? t.backToTranscript : t.models
  $('ui-language').textContent = settings.uiLanguage === 'my' ? 'English' : 'မြန်မာ'
  $('setupTitle').textContent = isMissing ? t.setupTitle : t.modelsTitle
  $('checking').hidden = !models.checking
  $('setupText').hidden = !isMissing
  const waiting = models.needed.filter((id) => !isRunning(id))
  const bytes = models.catalogue.reduce((sum, m) => sum + (waiting.includes(m.id) ? m.size : 0), 0)
  $('get').hidden = !waiting.length || models.checking
  $('get').textContent = `${t.downloadNeeded} (${size(bytes)})`
  $('voxnexus').hidden = models.ready.translation?.kind !== 'voxnexus'
  drawModels('speech')
  drawModels('translation')
  const problems = refused ? [refused, ...models.problems] : models.problems
  $('problems').replaceChildren(
    ...problems.map(({ file, problem }) => make('li', '', `${file} ${t[problem]}`)),
  )
}

/** @param {AppState} next */
function applyState(next) {
  const before = state.settings
  state = next
  draw()
  const { settings } = next
  if (before.uiLanguage !== settings.uiLanguage || before.source !== settings.source) listSources()
}

bridge.onEvent((event) => {
  if (event.type === 'state') applyState(event.state)
  if (event.type === 'line') addLine(event.line)
  if (event.type === 'cleared') $('lines').replaceChildren()
  if (event.type === 'about') openAbout()
  if (event.type === 'line' || event.type === 'cleared') showCount()
})

toggle.onclick = bridge.toggleListening
save.onclick = () => bridge.save()
clear.onclick = () => bridge.clear()
language.onchange = () => isLanguage(language.value) && bridge.change({ language: language.value })
target.onchange = () => {
  const { value } = target
  if (isTarget(value) || value === 'none') bridge.change({ target: value })
}
$('get').onclick = () => bridge.download(state.models.needed.filter((id) => !isRunning(id)))
source.onchange = () =>
  bridge.change(
    source.value === 'system'
      ? { source: 'system' }
      : { source: 'microphone', microphoneId: source.value },
  )
$('choose').onclick = async () => {
  refused = await bridge.chooseModel()
  draw()
}
$('folder').onclick = bridge.openModelsFolder
const about = /** @type {HTMLDialogElement} */ ($('about'))
const openAbout = () => about.open || about.showModal()
$('open-about').onclick = openAbout
about.onclick = ({ target }) => target === about && about.close() // outside the text
for (const button of /** @type {NodeListOf<HTMLElement>} */ (
  document.querySelectorAll('[data-link]')
)) {
  const name = /** @type {keyof typeof LINKS} */ (button.dataset.link)
  button.onclick = () => bridge.openLink(name)
}
$('models-toggle').onclick = () => {
  showModels = !showModels
  draw()
}
$('ui-language').onclick = () =>
  bridge.change({ uiLanguage: state.settings.uiLanguage === 'my' ? 'en' : 'my' })
navigator.mediaDevices.addEventListener('devicechange', listSources)

$('version').textContent = state.version
if (location.hash === '#about') openAbout()
draw()
await listSources()
for (const line of await bridge.lines()) addLine(line)
showCount()
transcript.scrollTop = transcript.scrollHeight
