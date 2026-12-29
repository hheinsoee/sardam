/* global demo, Segmenter */
const $ = (id) => document.getElementById(id), body = document.body, lines = $('lines'), plate = $('plate')
const SIZES = [18, 20, 22, 25, 28, 32, 38], MAX_LINES = 300
let stop = null, soundAt = 0, status = 'Loading the models…', live = '', problemUntil = 0

// ---- Choices, kept for the next launch
const saved = { size: 22, width: 760, original: true, language: 'ja', ...JSON.parse(localStorage.getItem('look') ?? '{}') }
function apply(change = {}) {
  Object.assign(saved, change); localStorage.setItem('look', JSON.stringify(saved))
  document.documentElement.style.setProperty('--size', saved.size + 'px'); document.documentElement.style.setProperty('--width', saved.width + 'px')
  body.classList.toggle('no-original', !saved.original); $('original').ariaPressed = saved.original
  $('smaller').disabled = saved.size === SIZES[0]; $('larger').disabled = saved.size === SIZES.at(-1)
  document.querySelector(`[name=lang][value=${saved.language}]`).checked = true
  toEnd()
}
const language = () => document.querySelector('[name=lang]:checked').value
const tellMain = () => demo.state({ on: !!stop, language: language() })

// ---- Text
const toEnd = () => { pickLines(); lines.scrollTop = lines.scrollHeight; fade() }
/** The short view shows the newest sentence and as many earlier ones as fit in about six rows, never half a sentence. */
function pickLines() {
  const all = [...lines.children]; all.forEach((el) => el.classList.remove('old'))
  let room = saved.size * 1.75 * 6
  all.toReversed().forEach((el, i) => { room -= el.offsetHeight; if (i && room < 0) { room = -Infinity; el.classList.add('old') } })
}
const fade = () => lines.classList.toggle('more', lines.scrollTop > 2)
lines.onscroll = fade
/** The bottom row: what is being said right now, or how the app is doing. */
function showNow(problem = false) {
  const el = $('now'); el.textContent = live || status; el.className = problem ? 'problem' : ''
  if (!problem) { el.scrollLeft = el.scrollWidth; el.classList.toggle('cut', el.scrollLeft > 0) }
}
function setStatus(text, problem) { if (text !== status || problem) { status = text; showNow(problem) } }
function addLine(burmese, original) {
  const atEnd = !body.classList.contains('tall') || lines.scrollHeight - lines.scrollTop - lines.clientHeight < 60
  const line = document.createElement('div'), my = document.createElement('div'), src = document.createElement('div')
  line.className = 'line'; my.className = 'my'; my.lang = 'my'; src.className = 'src'; my.textContent = burmese; src.textContent = original
  line.append(my, src); lines.append(line); plate.classList.add('has-lines')
  if (lines.children.length > MAX_LINES) lines.firstChild.remove()
  if (atEnd) toEnd()
}
demo.onEvent((e) => {
  if (e.type === 'error') { live = ''; problemUntil = Date.now() + 8000; setStatus(e.message, true) }
  if (e.type === 'held') { live = e.text; showNow() }
  if (e.type === 'sentence') addLine(e.burmese, e.original)
  if (e.type === 'language') { document.querySelector(`[name=lang][value=${e.language}]`).checked = true; changeLanguage() }
})

// ---- Sound
// Finds segments, and every 1.2 s sends the sound of the one still being spoken.
function listen() {
  const segmenter = new Segmenter(({ pcm, seconds, reason }) => demo.speech({ pcm: pcm.buffer, seconds, reason }), demo.quiet); let since = 0
  return { segmenter, push(frame) {
    segmenter.push(frame)
    if (++since >= 60 && segmenter.active && segmenter.frames.length >= 100) { since = 0; demo.partial({ pcm: segmenter.snapshot().buffer }) }
  } }
}
async function start() {
  const stream = await navigator.mediaDevices.getDisplayMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: true })
  stream.getVideoTracks().forEach((t) => t.stop())
  const track = stream.getAudioTracks()[0]
  if (!track || track.readyState === 'ended') { demo.openSettings(); throw new Error('Allow "Live Demo" in System Settings, then reopen this app') }
  await demo.begin(language())
  const ctx = new AudioContext({ sampleRate: 16000 })
  const code = `registerProcessor('frames', class extends AudioWorkletProcessor {
    constructor() { super(); this.f = new Float32Array(320); this.n = 0 }
    process([input]) { const c = input[0]; if (c) for (const v of c) { this.f[this.n++] = v; if (this.n === 320) { this.port.postMessage(this.f); this.f = new Float32Array(320); this.n = 0 } } return true } })`
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' })); await ctx.audioWorklet.addModule(url); URL.revokeObjectURL(url)
  const node = new AudioWorkletNode(ctx, 'frames', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' })
  const listener = listen(); let n = 0, peak = 0; soundAt = Date.now()
  node.port.onmessage = ({ data }) => {
    listener.push(data); for (const v of data) peak = Math.max(peak, Math.abs(v))
    if (++n % 5 === 0) {
      if (peak > 0.002) soundAt = Date.now()
      $('dot').style.setProperty('--level', 1 + Math.min(1, peak * 1.6)); peak = 0
      if (Date.now() > problemUntil) setStatus(Date.now() - soundAt > 15000 ? 'No sound for 15 seconds. Is the video playing?' : 'Listening')
    }
  }
  ctx.createMediaStreamSource(new MediaStream([track])).connect(node)
  return () => { track.stop(); node.port.onmessage = null; ctx.close(); $('dot').style.removeProperty('--level') }
}
async function turnOn() {
  if (stop || $('go').disabled) return
  $('go').disabled = true; setStatus('Starting…')
  try { stop = await start(); body.classList.add('on'); setStatus('Listening') } catch (e) { setStatus(e.message, true) }
  $('go').disabled = false; tellMain()
}
function turnOff() {
  if (!stop) return
  stop(); stop = null; demo.quiet(); body.classList.remove('on'); setStatus('Stopped'); tellMain()
}
async function changeLanguage() {
  apply({ language: language() }); tellMain()
  if (stop) { demo.quiet(); await demo.begin(language()) } // finish the open sentence in the old language first
}

// ---- Controls
$('go').onclick = () => (stop ? turnOff() : turnOn())
$('hide').onclick = () => { turnOff(); demo.hide() }
$('smaller').onclick = () => apply({ size: SIZES[SIZES.indexOf(saved.size) - 1] ?? SIZES[0] })
$('larger').onclick = () => apply({ size: SIZES[SIZES.indexOf(saved.size) + 1] ?? SIZES.at(-1) })
$('original').onclick = () => apply({ original: !saved.original })
$('tall').onclick = () => { $('tall').ariaPressed = body.classList.toggle('tall'); toEnd() }
document.querySelectorAll('[name=lang]').forEach((el) => (el.onchange = changeLanguage))

// ---- Floating: clicks outside the plate and the bar go to the app below
let over = false, hideBar = 0, drag = null
function setOver(next) {
  if (next === over || (drag && !next)) return
  over = next; demo.catchMouse(over); clearTimeout(hideBar)
  if (over) body.classList.add('over'); else hideBar = setTimeout(() => body.classList.remove('over'), 500)
}
document.addEventListener('mousemove', (e) => setOver(!!e.target.closest?.('.plate, .bar')))
document.documentElement.addEventListener('mouseleave', () => setOver(false))
const settle = async () => { const { x, y, width, height } = plate.getBoundingClientRect(); body.dataset.anchor = await demo.settle({ x, y, width, height }) }

plate.onpointerdown = (e) => {
  if (e.button !== 0) return
  const side = Number(e.target.dataset.side) || 0
  drag = { x: e.screenX, y: e.screenY, side, width: saved.width }
  plate.setPointerCapture(e.pointerId)
  if (!side) { plate.classList.add('dragging'); demo.dragStart() }
}
plate.onpointermove = (e) => {
  if (!drag) return
  const dx = e.screenX - drag.x, dy = e.screenY - drag.y
  if (drag.side) apply({ width: Math.round(Math.max(440, Math.min(innerWidth - 40, drag.width + 2 * dx * drag.side))) })
  else demo.dragMove(dx, dy)
}
plate.onpointerup = plate.onpointercancel = () => { if (!drag) return; drag = null; plate.classList.remove('dragging'); settle() }

apply()
demo.anchor().then((anchor) => (body.dataset.anchor = anchor))
demo.ready().then((error) => { if (error) return setStatus(error, true); $('go').disabled = false; setStatus('Ready. Press Start, then play the video.'); tellMain() })
