/** @import { AppState, Line, Settings } from '../shared/types.js' */
import { TEXT_SIZES, WIDTH } from '../core/settings.js'
import { BARS } from '../core/spectrum.js'
import { isLanguage, isTarget } from '../shared/languages.js'
import { SourceError, listen } from './capture.js'
import { $, fillLanguages, isNewLocale, label, make, translatePage } from './dom.js'

const { bridge } = window
const { body } = document
const lines = $('lines')
const plate = $('plate')
const go = /** @type {HTMLButtonElement} */ ($('go'))
const smaller = /** @type {HTMLButtonElement} */ ($('smaller'))
const larger = /** @type {HTMLButtonElement} */ ($('larger'))
const spoken = /** @type {HTMLSelectElement} */ ($('spoken'))
const target = /** @type {HTMLSelectElement} */ ($('target'))

const MAX_LINES = 300
const NO_SOUND_AFTER = 15_000
const SHOW_PROBLEM_FOR = 8_000

let state = await bridge.state()
const text = () => state.locale.texts

/** Stops listening. null when we are not listening. @type {(() => void) | null} */
let stop = null
let isStarting = false
let wasOn = false
let soundAt = 0
let isBehind = false
/** What is being said right now, not translated yet. */
let held = ''
let problem = { text: '', until: 0 }

// ---- The bottom row: what is being said, or how the app is doing

function statusText() {
  const t = text()
  if (state.engines === 'waiting for models') return t.needModels
  if (state.engines === 'loading') return t.loading
  if (state.engines === 'failed') return t.engineFailed
  if (isStarting) return t.starting
  if (!stop) return wasOn ? t.stopped : t.ready
  if (Date.now() - soundAt > NO_SOUND_AFTER) {
    return state.settings.source === 'system' ? t.noSoundSystem : t.noSoundMicrophone
  }
  return isBehind ? t.behind : held || t.listening
}

function showNow() {
  const now = $('now')
  const isProblem = Date.now() < problem.until
  const next = isProblem ? problem.text : statusText()
  if (now.textContent === next && now.classList.contains('problem') === isProblem) return
  now.textContent = next
  now.className = isProblem ? 'problem' : ''
  if (isProblem || next !== held) return
  now.scrollLeft = now.scrollWidth // the newest words are at the end
  now.classList.toggle('cut', now.scrollLeft > 0)
}

/** @param {string} message @param {number} [duration] */
function showProblem(message, duration = SHOW_PROBLEM_FOR) {
  problem = { text: message, until: Date.now() + duration }
  showNow()
}

// ---- Lines

const fade = () => lines.classList.toggle('more', lines.scrollTop > 2)
lines.onscroll = fade

/** The short view shows the newest sentence and as many earlier ones as fit in about six rows, never half a sentence. */
function pickLines() {
  const all = /** @type {HTMLElement[]} */ ([...lines.children])
  for (const line of all) line.classList.remove('old')
  let room = state.settings.textSize * 1.75 * 6
  all.reverse().forEach((line, i) => {
    room -= line.offsetHeight
    if (i === 0 || room >= 0) return
    room = -Infinity
    line.classList.add('old')
  })
}

function toEnd() {
  pickLines()
  lines.scrollTop = lines.scrollHeight
  fade()
}

/** @param {Line} line */
function addLine({ original, language, target: to, translation }) {
  const isTall = body.classList.contains('tall')
  const atEnd = !isTall || lines.scrollHeight - lines.scrollTop - lines.clientHeight < 60
  const row = make('div', to && !translation ? 'line failed' : 'line')
  const main = make('div', 'text', translation ?? original)
  main.lang = translation && to ? to : language
  row.append(main)
  if (to) row.append(make('div', 'src', translation ? original : text().notTranslated))
  for (const part of row.children) /** @type {HTMLElement} */ (part).dir = 'auto'
  lines.append(row)
  plate.classList.add('has-lines')
  if (lines.children.length > MAX_LINES) lines.firstElementChild?.remove()
  if (atEnd) toEnd()
}

const bars = Array.from({ length: BARS }, () => make('i'))
$('voice').append(...bars)
/** @param {number[]} loudness None for the still picture. */
function drawBars(loudness) {
  bars.forEach((bar, i) => (bar.style.transform = `scaleY(${0.17 + 0.83 * (loudness[i] ?? 0)})`))
}
drawBars([])

// ---- Drawing the state

/** @param {Settings} settings */
function applyLook({ textSize, width, showOriginal, language, target: to }) {
  document.documentElement.style.setProperty('--size', `${textSize}px`)
  document.documentElement.style.setProperty('--width', `${width}px`)
  body.classList.toggle('no-original', !showOriginal)
  $('original').ariaPressed = String(showOriginal)
  smaller.disabled = textSize === TEXT_SIZES[0]
  larger.disabled = textSize === TEXT_SIZES.at(-1)
  spoken.value = language
  target.value = to
  toEnd()
}

/** @param {AppState} next */
function applyState(next) {
  const before = state.settings
  state = next
  if (isNewLocale(next)) {
    const t = text()
    translatePage(next)
    fillLanguages(spoken, target, next)
    label('spoken', t.spokenLanguage)
    label('target', t.translateTo)
    label('smaller', t.smaller)
    label('larger', t.larger)
    label('original', t.original)
    label('tall', t.earlier)
    label('openMain', t.openMain)
    label('hide', t.hide)
  }
  applyLook(next.settings)
  go.disabled = isStarting || next.engines === 'loading' || next.engines === 'failed'
  const { source, microphoneId } = next.settings
  if (stop && (source !== before.source || microphoneId !== before.microphoneId)) void restart()
  if (stop && next.engines !== 'ready') turnOff()
  showNow()
}

bridge.onEvent((event) => {
  if (event.type === 'state') applyState(event.state)
  if (event.type === 'line') addLine(event.line)
  if (event.type === 'held') held = event.text
  if (event.type === 'behind') isBehind = event.behind
  if (event.type === 'error') showProblem(text().engineProblem)
  if (/** @type {{ type: string }} */ (event).type === 'cleared') {
    lines.replaceChildren()
    plate.classList.remove('has-lines')
  }
  showNow()
})

// ---- Start and stop

async function turnOn() {
  if (state.engines === 'waiting for models') return bridge.openMainWindow()
  if (stop || isStarting || state.engines !== 'ready') return
  isStarting = go.disabled = true
  problem.until = 0
  showNow()
  const { source, microphoneId } = state.settings
  try {
    if (source === 'microphone' && !(await bridge.askForMicrophone()))
      throw new SourceError('denied')
    await bridge.begin()
    stop = await listen({
      source,
      microphoneId,
      onPartial: (pcm) => bridge.partial(/** @type {ArrayBuffer} */ (pcm.buffer)),
      onSegment: ({ pcm, reason }) =>
        bridge.speech(/** @type {ArrayBuffer} */ (pcm.buffer), reason),
      onQuiet: bridge.quiet,
      onLevel(peak) {
        if (peak > 0.002) soundAt = Date.now()
        showNow()
      },
      onBars: matchMedia('(prefers-reduced-motion: reduce)').matches ? undefined : drawBars,
      onLost() {
        turnOff()
        showProblem(text().sourceLost, 60_000)
      },
    })
    soundAt = Date.now()
    wasOn = true
  } catch (error) {
    const isDenied = error instanceof SourceError && error.reason === 'denied'
    const t = text()
    if (isDenied) bridge.openPrivacySettings(source)
    else console.error(error)
    const help = source === 'system' ? t.allowSystem : t.allowMicrophone
    showProblem(isDenied ? help : t.sourceFailed, 60_000)
  }
  isStarting = go.disabled = false
  body.classList.toggle('on', !!stop)
  bridge.listening(!!stop)
  showNow()
}

function turnOff() {
  if (!stop) return
  stop()
  stop = null
  bridge.quiet() // translate what is still open
  drawBars([])
  body.classList.remove('on')
  bridge.listening(false)
  showNow()
}

async function restart() {
  turnOff()
  await turnOn()
}

// The menu bar button calls these.
window.turnOn = turnOn
window.turnOff = turnOff

// ---- Controls

/** @param {1 | -1} step */
const resize = (step) => {
  const textSize = TEXT_SIZES[TEXT_SIZES.indexOf(state.settings.textSize) + step]
  if (textSize) bridge.change({ textSize })
}
go.onclick = () => (stop ? turnOff() : void turnOn())
smaller.onclick = () => resize(-1)
larger.onclick = () => resize(1)
$('original').onclick = () => bridge.change({ showOriginal: !state.settings.showOriginal })
$('tall').onclick = () => {
  $('tall').ariaPressed = String(body.classList.toggle('tall'))
  toEnd()
}
$('openMain').onclick = bridge.openMainWindow
$('hide').onclick = () => {
  turnOff()
  bridge.hide()
}
spoken.onchange = () => isLanguage(spoken.value) && bridge.change({ language: spoken.value })
target.onchange = () => {
  const { value } = target
  if (isTarget(value) || value === 'none') bridge.change({ target: value })
}

// ---- Floating: clicks outside the plate and the bar go to the app below

let isOver = false
/** @type {ReturnType<typeof setTimeout> | undefined} */
let hideBar
/** @type {{ x: number, y: number, side: number, width: number } | null} */
let drag = null

/** @param {boolean} next */
function setOver(next) {
  if (next === isOver || (drag && !next)) return
  isOver = next
  bridge.catchMouse(isOver)
  clearTimeout(hideBar)
  if (isOver) body.classList.add('over')
  else hideBar = setTimeout(() => body.classList.remove('over'), 500)
}
document.addEventListener('mousemove', ({ target }) =>
  setOver(target instanceof Element && !!target.closest('.plate, .bar')),
)
document.documentElement.addEventListener('mouseleave', () => setOver(false))

plate.onpointerdown = (event) => {
  if (event.button !== 0) return
  const side = Number(/** @type {HTMLElement} */ (event.target).dataset.side) || 0
  drag = { x: event.screenX, y: event.screenY, side, width: state.settings.width }
  plate.setPointerCapture(event.pointerId)
  if (side) return
  plate.classList.add('dragging')
  bridge.dragStart()
}
plate.onpointermove = (event) => {
  if (!drag) return
  const dx = event.screenX - drag.x
  if (!drag.side) return bridge.dragMove(dx, event.screenY - drag.y)
  const wanted = Math.min(innerWidth - 40, drag.width + 2 * dx * drag.side)
  state.settings.width = Math.round(Math.max(WIDTH.min, Math.min(WIDTH.max, wanted)))
  applyLook(state.settings)
}
plate.onpointerup = plate.onpointercancel = async () => {
  if (!drag) return
  if (drag.side) bridge.change({ width: state.settings.width })
  drag = null
  plate.classList.remove('dragging')
  const { x, y, width, height } = plate.getBoundingClientRect()
  body.dataset.anchor = await bridge.settle({ x, y, width, height })
}

body.dataset.anchor = state.settings.place?.anchor ?? 'bottom'
applyState(state)
