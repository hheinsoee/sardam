/** @import { Links } from '../core/links.js' */
/** @import { LanguageCode } from '../shared/languages.js' */
/** @import { IconName } from './icons.js' */
/** @import { AppState, CatalogueModel, Line, LocaleChoice, MainBridge, ModelProblem, ModelRole } from '../shared/types.js' */
import { THEMES } from '../core/settings.js'
import { clock } from '../core/transcript.js'
import { isLanguage, isTarget, knows, languageName } from '../shared/languages.js'
import { $, fillLanguages, inside, isNewLocale, label, make, translatePage } from './dom.js'
import { drawIcons, face, icon } from './icons.js'

const bridge = /** @type {MainBridge} */ (/** @type {unknown} */ (window.bridge))
const transcript = $('transcript')
const source = /** @type {HTMLSelectElement} */ ($('source'))
const language = /** @type {HTMLSelectElement} */ ($('language'))
const target = /** @type {HTMLSelectElement} */ ($('target'))
const toggle = /** @type {HTMLButtonElement} */ ($('toggle'))
const save = /** @type {HTMLButtonElement} */ ($('save'))
const clear = /** @type {HTMLButtonElement} */ ($('clear'))
const autoCheck = /** @type {HTMLInputElement} */ ($('auto-check'))

const updateWindow = /** @type {HTMLDialogElement} */ ($('update'))
const languagesWindow = /** @type {HTMLDialogElement} */ ($('languages'))
const appLanguage = /** @type {HTMLSelectElement} */ ($('app-language'))
const theme = /** @type {HTMLSelectElement} */ ($('theme'))

let state = await bridge.state()
const VIEWS = /** @type {const} */ (['transcript', 'models', 'settings', 'about'])
/** The open page. The models page opens by itself when a model is missing. @type {typeof VIEWS[number]} */
let view = 'transcript'
/** Whether it opened by itself, so that it also closes by itself. */
let isAutomatic = false
/** The lists that show every model, not only the ones that matter now. @type {Set<ModelRole>} */
const opened = new Set()
/** The file somebody just chose, when it cannot be used. @type {{ file: string, problem: ModelProblem } | null} */
let refused = null
const text = () => state.locale.texts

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
  $('tools').hidden = isEmpty
}

/** Microphone names are hidden by the system until the permission is given. */
async function listSources() {
  const t = text()
  const { source: chosen, microphoneId } = state.settings
  const show = (/** @type {MediaDeviceInfo[]} */ devices) => {
    source.replaceChildren(new Option(t.sourceSystem, 'system'), new Option(t.sourceMicrophone, ''))
    for (const { label, deviceId } of devices) source.append(new Option(label, deviceId))
    source.value = chosen === 'system' ? 'system' : microphoneId
    if (source.selectedIndex < 0) source.value = '' // that microphone is not connected
  }
  if (!source.length) show([]) // the names can take seconds, and an empty menu looks broken
  const devices = await navigator.mediaDevices.enumerateDevices()
  show(
    devices.filter(
      (d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default' && d.label,
    ),
  )
}

/** @param {number} bytes */
const size = (bytes) =>
  bytes < 1e9 ? `${Math.round(bytes / 1e6)} MB` : `${(bytes / 1e9).toFixed(1)} GB`
/** A web address as people write it. @param {string} url */
const short = (url) => url.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '')
/** @param {string} id */
const isRunning = (id) => {
  const download = state.models.downloads[id]
  return !!download && !download.problem
}

/** The models of our list, then the ones somebody added. @param {ModelRole} role */
function drawModels(role) {
  const { catalogue, installed, ready, downloads, recommended } = state.models
  const t = text()
  const isFirst = (/** @type {CatalogueModel} */ m) => Number(m.id === recommended[role])
  const listed = catalogue.filter((m) => m.role === role).sort((a, b) => isFirst(b) - isFirst(a))
  const own = installed.filter((m) => m.role === role && !m.id)
  const list = $(role)
  // Rows stay the same elements, so a click is never lost while a download reports its progress.
  while (list.children.length > listed.length + own.length) list.lastElementChild?.remove()
  while (list.children.length < listed.length + own.length) list.append(modelRow())

  /** @param {number} index @param {{ id: string, name: string, facts: string, about: string, licence?: string, page?: string, problem?: boolean, mark?: string, progress?: number }} show @param {[IconName, string] | null} action @param {() => void} [onclick] */
  function fill(index, show, action, onclick) {
    const row = /** @type {HTMLElement} */ (list.children[index])
    if (row.dataset.id !== show.id) {
      row.dataset.id = show.id
      row.querySelector('details')?.removeAttribute('open') // it was opened for another model
    }
    row.classList.toggle('failed', !!show.problem)
    row.classList.toggle('used', show.mark === t.inUse)
    inside(row, '.name').textContent = show.name
    inside(row, '.facts').textContent = show.facts
    inside(row, '.about').textContent = show.about
    inside(row, '.licence').textContent = show.licence ?? ''
    inside(row, '.address').textContent = show.page ? short(show.page) : ''
    inside(row, '.address').onclick = () => bridge.openModelPage(show.id)
    inside(row, '.mark').textContent = show.mark ?? ''
    const bar = /** @type {HTMLProgressElement} */ (inside(row, 'progress'))
    bar.hidden = show.progress === undefined
    bar.value = show.progress ?? 0
    const button = /** @type {HTMLButtonElement} */ (inside(row, '.action'))
    button.hidden = !action
    if (action) face(button, ...action)
    button.onclick = onclick ?? null
  }
  const { language } = state.settings
  /** Somebody who picks a model that knows only Burmese wants to hear Burmese. @param {string} file @param {LanguageCode[]} [only] */
  const use = (file, only) => () => {
    if (role === 'translation') return bridge.change({ translationModel: file })
    const isKnown = !only || only.includes(language)
    bridge.change({ speechModel: file, language: isKnown ? language : only[0] })
  }

  let others = 0
  for (const [index, { id, url, page, name, about, licence, ...model }] of listed.entries()) {
    const languages = (model.recommend_lang ?? [])
      .filter((code) => isLanguage(code) || isTarget(code))
      .map((code) => languageName(code, state))
    const goodFor = languages.length ? ` · ${t.goodFor} ${languages.join(', ')}` : ''
    const show = {
      id,
      name,
      facts: size(model.size) + goodFor,
      about: about[state.settings.uiLanguage] ?? about.en,
      licence,
      page,
    }
    const file = installed.find((m) => m.id === id)?.file
    const download = downloads[id]
    // Not for somebody whose model is good at this language too. It would only raise doubts.
    const code = role === 'speech' ? language : state.settings.target
    const inUse = catalogue.find((m) => m.id === ready[role]?.id)
    const isFine = !!ready[role] && (!inUse || !!inUse.recommend_lang?.includes(code))
    inside(list.children[index], '.tag').hidden = isFine || recommended[role] !== id
    const matters = !!file || !!download || recommended[role] === id
    list.children[index].toggleAttribute('hidden', !matters && !opened.has(role))
    if (!matters) others++
    if (ready[role]?.id === id) fill(index, { ...show, mark: t.inUse }, null)
    else if (role === 'speech' && !model.languages && !knows(model, language)) {
      fill(index, { ...show, mark: t.notForLanguage }, null)
    } else if (file) fill(index, show, ['check', t.use], use(file, model.languages))
    else if (!url) fill(index, show, ['external-link', t.openPage], () => bridge.openModelPage(id))
    else if (!download) fill(index, show, ['download', t.download], () => bridge.download([id]))
    else if (download.problem) {
      const problem = { ...show, facts: t[download.problem], problem: true }
      fill(index, problem, ['download', t.download], () => bridge.download([id]))
    } else {
      const mark = `${Math.round(download.received / 1e6)} / ${Math.round(download.size / 1e6)} MB`
      const progress = download.received / download.size
      fill(index, { ...show, mark, progress }, ['square', t.stopDownload], () =>
        bridge.stopDownload(id),
      )
    }
  }
  for (const [index, { name, file, size: bytes }] of own.entries()) {
    const at = listed.length + index
    const isUsed = ready[role]?.file === file
    list.children[at].removeAttribute('hidden')
    inside(list.children[at], '.tag').hidden = true
    const show = { id: file, name, facts: `${size(bytes)} · ${file}`, about: t.own }
    if (isUsed) fill(at, { ...show, mark: t.inUse }, null)
    else fill(at, show, ['check', t.use], use(file))
  }
  const all = $(`all-${role}`)
  const isOpen = opened.has(role)
  all.hidden = !others
  all.ariaExpanded = String(isOpen)
  face(all, 'chevron-down', isOpen ? t.showFewer : `${t.showAll} (${listed.length + own.length})`)
}

function modelRow() {
  const row = make('li')
  const details = make('details') // the facts to choose by are always there, the rest after a click
  const summary = make('summary')
  const title = make('h3')
  const tag = make('span', 'tag')
  tag.dataset.t = 'recommended'
  tag.textContent = text().recommended
  title.append(make('span', 'name'), tag)
  summary.append(icon('chevron-down'), title, make('p', 'facts'))
  details.append(summary, make('p', 'about'), make('p', 'licence'), make('button', 'address'))
  row.append(details, make('span', 'mark'), make('button', 'action'), make('progress'))
  return row
}

function fillAppLanguages() {
  appLanguage.replaceChildren(
    ...state.locales.map(({ code, name }) => new Option(name, code)),
    make('hr'),
    new Option(text().moreLanguages, ''),
  )
}

/** Shows every language on GitHub. Choosing one gets its newest texts. */
async function openLanguages() {
  const news = $('languages-news')
  $('all-languages').replaceChildren()
  news.textContent = text().looking
  languagesWindow.showModal()
  const online = await bridge.onlineLocales()
  news.textContent = online ? '' : text().offline
  /** @param {LocaleChoice} choice */
  const row = ({ code, name }) => {
    const button = make('button')
    const words = make('span', '', name)
    words.lang = code
    button.append(words, make('small', '', code))
    button.onclick = async () => {
      news.textContent = text().looking
      if (await bridge.fetchLocale(code)) languagesWindow.close()
      else news.textContent = text().offline
    }
    return button
  }
  $('all-languages').replaceChildren(...(online ?? state.locales).map(row))
}

function statusText() {
  const t = text()
  if (state.engines === 'waiting for models') return t.needModels
  if (state.engines === 'loading') return t.loading
  if (state.engines === 'failed') return t.engineFailed
  return state.listening ? t.listening : t.readyShort
}

function draw() {
  const t = text()
  const { models, listening, settings, engines } = state
  const isMissing = engines === 'waiting for models'
  if (isNewLocale(state)) {
    translatePage(state)
    fillLanguages(language, target, state)
    fillAppLanguages()
    theme.replaceChildren(...THEMES.map((name) => new Option(t[`${name}Theme`], name)))
    label('source', t.source)
    label('language', t.spokenLanguage)
    label('target', t.translateTo)
    for (const id of ['list-news', 'update-news']) $(id).textContent = '' // in the old language
  }
  for (const name of VIEWS) {
    $(`page-${name}`).hidden = name !== view
    $(`tab-${name}`).ariaSelected = String(name === view)
  }
  document.body.classList.toggle('on', listening)
  document.body.classList.toggle('microphone', settings.source === 'microphone')
  face(toggle, listening ? 'square' : 'play', listening ? t.stop : t.start)
  toggle.disabled = engines === 'loading' || engines === 'failed'
  $('dot').className = engines === 'ready' ? 'good' : engines === 'loading' ? 'busy' : 'bad'
  $('status').textContent = statusText()
  language.value = settings.language
  target.value = settings.target
  appLanguage.value = settings.uiLanguage
  theme.value = settings.theme

  $('setupTitle').textContent = isMissing ? t.setupTitle : t.modelsTitle
  $('checking').hidden = !models.checking
  $('setupText').hidden = !isMissing
  const isOtherLanguage = !models.ready.speech && models.installed.some((m) => m.role === 'speech')
  $('setupText').textContent = isOtherLanguage ? t.setupLanguage : t.setupText
  const waiting = models.needed.filter((id) => !isRunning(id))
  const bytes = models.catalogue.reduce((sum, m) => sum + (waiting.includes(m.id) ? m.size : 0), 0)
  $('get').hidden = !waiting.length || models.checking
  face($('get'), 'download', `${t.downloadNeeded} (${size(bytes)})`)
  $('list-address').textContent = short(state.links.models)
  drawModels('speech')
  drawModels('translation')
  for (const [role, code] of /** @type {const} */ ([
    ['speech', settings.language],
    ['translation', settings.target],
  ])) {
    const isWanted = (/** @type {CatalogueModel} */ m) =>
      m.role === role && !!m.recommend_lang?.includes(code)
    $(`none-for-${role}`).hidden = code === 'none' || models.catalogue.some(isWanted)
    $(`none-for-${role}`).textContent = `${t.noneFor} ${languageName(code, state)}`
  }
  const problems = refused ? [refused, ...models.problems] : models.problems
  $('problems').replaceChildren(
    ...problems.map(({ file, problem }) => make('li', '', `${file} ${t[problem]}`)),
  )

  $('version').textContent = state.version
  autoCheck.checked = settings.checkUpdates
  $('voxnexus').hidden = models.ready.translation?.kind !== 'voxnexus'
  drawUpdate()
}

/** Small numbers with one more digit. @param {number} bytes */
const megabytes = (bytes) => (bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)

function drawUpdate() {
  const t = text()
  const { update, settings, version } = state
  $('open-update').hidden = !update
  if (!update) return updateWindow.close()
  const { releases, step, received, size: bytes, problem } = update
  const title = `${t.newVersion} ${releases[0].version}`
  face($('open-update'), 'circle-arrow-up', title)
  $('update-title').textContent = title
  $('update-from').textContent = `${t.youHave} ${version}`
  $('changes').replaceChildren(
    ...releases.flatMap(({ version: number, changes }) => {
      const list = make('ul')
      const items = changes[settings.uiLanguage] ?? changes.en
      list.append(...items.map((item) => make('li', '', item)))
      return releases.length > 1 ? [make('h3', '', number), list] : [list]
    }),
  )
  const progress = /** @type {HTMLProgressElement} */ ($('update-progress'))
  progress.hidden = step !== 'downloading'
  progress.value = received / bytes
  const texts = {
    new: problem ? t[problem] : t.updateNote,
    downloading: `${megabytes(received)} / ${megabytes(bytes)} MB`,
    ready: t.updateReady,
    installing: t.installing,
  }
  $('update-state').textContent = texts[step]
  $('update-state').classList.toggle('bad', !!problem)
  const go = /** @type {HTMLButtonElement} */ ($('update-go'))
  go.disabled = step === 'installing'
  if (step === 'downloading') face(go, 'square', t.stopDownload)
  else if (step === 'new')
    face(go, 'download', `${problem ? t.download : t.update} · ${megabytes(bytes)} MB`)
  else face(go, 'refresh-cw', t.restart)
  go.onclick =
    step === 'new'
      ? bridge.downloadUpdate
      : step === 'downloading'
        ? bridge.stopUpdate
        : bridge.installUpdate
}

/** @param {typeof view | 'update'} next */
function open(next) {
  if (next !== 'update') {
    view = next
    isAutomatic = false
  } else if (state.update && !updateWindow.open) updateWindow.showModal()
  draw()
}

/** @param {AppState} next */
function applyState(next) {
  const before = state
  state = next
  const isMissing = next.engines === 'waiting for models'
  const mayMove = view === 'transcript' || view === 'models'
  if (mayMove && isMissing !== (before.engines === 'waiting for models')) {
    if (isMissing) isAutomatic = view !== 'models'
    if (isMissing) view = 'models'
    else if (isAutomatic) view = 'transcript'
  }
  draw()
  const { uiLanguage, source: chosen } = next.settings
  if (before.settings.uiLanguage !== uiLanguage || before.settings.source !== chosen) listSources()
}

bridge.onEvent((event) => {
  if (event.type === 'state') applyState(event.state)
  if (event.type === 'line') addLine(event.line)
  if (event.type === 'cleared') $('lines').replaceChildren()
  if (event.type === 'open') open(event.view)
  if (event.type === 'line' || event.type === 'cleared') showCount()
})

toggle.onclick = () =>
  state.engines === 'waiting for models' ? open('models') : bridge.toggleListening()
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
for (const role of /** @type {const} */ (['speech', 'translation'])) {
  $(`all-${role}`).onclick = () => {
    if (!opened.delete(role)) opened.add(role)
    drawModels(role)
  }
}
$('refresh').onclick = async () => {
  const button = /** @type {HTMLButtonElement} */ ($('refresh'))
  const news = $('list-news')
  button.disabled = true
  news.textContent = text().looking
  const answer = await bridge.updateList()
  const t = text()
  if (answer === 'no connection') news.textContent = t.offline
  else if (answer === 'too new') news.textContent = t.listTooNew
  else news.textContent = answer.length ? `${t.listNew} ${answer.join(', ')}` : t.listSame
  button.disabled = false
}
$('check-update').onclick = async () => {
  const button = /** @type {HTMLButtonElement} */ ($('check-update'))
  const news = $('update-news')
  button.disabled = true
  news.textContent = text().looking
  const answer = await bridge.checkUpdate()
  const answers = { new: '', newest: text().isNewest, 'no connection': text().offline }
  news.textContent = answers[answer]
  button.disabled = false
  if (answer === 'new') open('update')
}
theme.onchange = () => bridge.change({ theme: THEMES[theme.selectedIndex] })
autoCheck.onchange = () => bridge.change({ checkUpdates: autoCheck.checked })
$('open-update').onclick = () => open('update')
for (const name of VIEWS) $(`tab-${name}`).onclick = () => open(name)
for (const { name, github } of state.contributors) {
  const button = make('button', 'person')
  const picture = make('img')
  picture.alt = ''
  picture.onerror = () => picture.replaceWith(icon('users')) // somebody who was added just now
  picture.src = `people/${github}.png`
  button.append(picture, make('span', '', name))
  button.onclick = () => bridge.openContributor(github)
  $('people').append(button)
}
for (const button of /** @type {NodeListOf<HTMLElement>} */ (
  document.querySelectorAll('[data-link]')
)) {
  const name = /** @type {keyof Links} */ (button.dataset.link)
  button.onclick = () => bridge.openLink(name)
}
appLanguage.onchange = () => {
  const { value } = appLanguage
  if (value) return bridge.change({ uiLanguage: value })
  appLanguage.value = state.settings.uiLanguage
  void openLanguages()
}
$('close-languages').onclick = () => languagesWindow.close()
navigator.mediaDevices.addEventListener('devicechange', listSources)

drawIcons()
if (state.engines === 'waiting for models') view = 'models'
open(VIEWS.find((name) => location.hash === `#${name}`) ?? view)
isAutomatic = state.engines === 'waiting for models'
if (location.hash === '#update') open('update')
await listSources()
for (const line of await bridge.lines()) addLine(line)
showCount()
transcript.scrollTop = transcript.scrollHeight
