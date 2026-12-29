/** @import { AppState, CatalogueModel, Download, Line, Model, ModelRole, Settings, SubtitleEvent } from '../shared/types.js' */
/** @import { IpcMainEvent, IpcMainInvokeEvent, WebContents } from 'electron' */
import {
  Menu,
  app,
  dialog,
  ipcMain,
  nativeTheme,
  net,
  session as webSession,
  shell,
  systemPreferences,
} from 'electron'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import contributors from '../../contributors.json' with { type: 'json' }
import { LINKS, readLinks } from '../core/links.js'
import { bestFor, fileNameOf, keepOwned, readList, recommended } from '../core/models.js'
import { Session } from '../core/session.js'
import { DEFAULTS, parseSettings } from '../core/settings.js'
import { day, toText } from '../core/transcript.js'
import { isLocaleCode, isTarget, knows, needsTranslation } from '../shared/languages.js'
import { DownloadError, download } from './download.js'
import {
  ChatTranslationEngine,
  ConformerEngine,
  SpeechEngine,
  TranslationEngine,
} from './engines.js'
import { LocaleStore } from './locale-store.js'
import { MainWindow } from './main-window.js'
import { MenuBar } from './menu-bar.js'
import { loadList, saveList } from './model-list.js'
import { ModelStore } from './model-store.js'
import { fetchJson, onMain } from './online.js'
import { ORIGIN, registerPages, servePages } from './pages.js'
import { reopenAfterQuit, replaceApp } from './replace-app.js'
import { loadSettings, saveSettings } from './settings-file.js'
import { SubtitleWindow } from './subtitle-window.js'
import { Updates } from './updates.js'

const MINUTE = 60 * 1000
/** Longer than any segment: 14 s of 16 kHz sound is 448 kB. */
const MAX_SOUND = 1_000_000
const PRIVACY =
  process.platform === 'darwin'
    ? {
        system: 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
        microphone: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone',
      }
    : { system: 'ms-settings:sound', microphone: 'ms-settings:privacy-microphone' }

const enginesFolder = app.isPackaged
  ? path.join(process.resourcesPath, 'engines')
  : path.resolve(import.meta.dirname, `../../resources/engines/${process.platform}-${process.arch}`)
/** @param {string} name */
const program = (name) =>
  path.join(enginesFolder, process.platform === 'win32' ? `${name}.exe` : name)

registerPages()
if (!app.requestSingleInstanceLock()) app.quit()
else app.whenReady().then(run)

function run() {
  const settingsFile = path.join(app.getPath('userData'), 'settings.json')
  /** Electron's own requests follow the proxy settings of the system. @param {string} url @param {RequestInit} init */
  const request = (url, init) => net.fetch(url, init)
  const locales = new LocaleStore({
    bundled: path.resolve(import.meta.dirname, '../../locales'),
    folder: path.join(app.getPath('userData'), 'locales'),
    version: app.getVersion(),
    request,
  })
  const system = app.getPreferredSystemLanguages().map((tag) => tag.split('-')[0])
  // Most speech in videos and calls is English, so an English system says nothing about the reader.
  const target = system.filter((code) => code !== 'en').find(isTarget) ?? DEFAULTS.target

  const memory = os.totalmem() / 2 ** 30
  const listFile = path.join(app.getPath('userData'), 'model-list.json')

  const settings = loadSettings(settingsFile, { ...DEFAULTS, target })
  nativeTheme.themeSource = settings.theme
  /** @type {AppState} */
  const state = {
    version: app.getVersion(),
    settings,
    locale: locales.get(settings.uiLanguage),
    locales: locales.choices,
    contributors: contributors.people,
    links: LINKS,
    update: null,
    models: {
      catalogue: loadList(listFile),
      installed: [],
      ready: { speech: null, translation: null },
      recommended: { speech: '', translation: '' },
      needed: [],
      downloads: {},
      checking: true,
      problems: [],
    },
    engines: 'loading',
    listening: false,
    unsaved: false,
  }
  /** The transcript. It exists only here until someone saves it. @type {Line[]} */
  let lines = []
  /** @type {{ speech: SpeechEngine | ConformerEngine, translation: TranslationEngine | ChatTranslationEngine | null, translationPath?: string, loading?: string, session: Session } | null} */
  let engines = null
  /** The models that did not start, so we do not try the same ones again and again. */
  let failedKey = ''
  let startWhenReady = false
  const text = () => state.locale.texts

  servePages()
  allowOnlyOurPages()

  const store = new ModelStore(path.join(app.getPath('userData'), 'models'), state.models.catalogue)
  const subtitles = new SubtitleWindow({
    place: state.settings.place,
    onPlace: (place) => change({ place }),
  })
  const main = new MainWindow({ onFocus: () => void checkModels() })
  const menuBar = new MenuBar({
    state: () => state,
    toggle,
    isShown: () => subtitles.window.isVisible(),
    show: (yes) => (yes ? subtitles.window.showInactive() : subtitles.window.hide()),
    openMain: () => main.open(),
    openUpdate: () => main.open('update'),
    change,
  })

  /** @param {SubtitleEvent | { type: 'cleared' }} event */
  function send(event) {
    for (const window of [subtitles.window, main.window]) {
      if (window && !window.isDestroyed()) window.webContents.send('event', event)
    }
  }

  /** @param {Partial<AppState>} [next] */
  function update(next = {}) {
    Object.assign(state, next)
    state.models.recommended = recommendedModels()
    state.models.needed = neededModels()
    menuBar.paint(state)
    if (next.settings) setAppMenu()
    send({ type: 'state', state })
  }

  /** @param {Partial<Settings>} next */
  function change(next) {
    const before = state.settings
    const settings = parseSettings({ ...before, ...next }, before)
    const { uiLanguage: chosen } = settings
    // During the setup, somebody who reads the app in Thai gets the models for Thai. English says
    // nothing about the reader, because most people know the word for it.
    const isSetup = !state.models.ready.translation && !next.target && chosen !== before.uiLanguage
    if (isSetup && chosen !== 'en' && isTarget(chosen)) settings.target = chosen
    saveSettings(settingsFile, settings)
    if (settings.theme !== before.theme) nativeTheme.themeSource = settings.theme
    update({ settings, locale: locales.get(chosen), locales: locales.choices })
    if (
      settings.speechModel !== before.speechModel ||
      settings.translationModel !== before.translationModel ||
      settings.language !== before.language // another speech model may know it
    ) {
      void checkModels()
    } else if (settings.target !== before.target) {
      void loadEngines() // the translation model may be needed now, or no longer
    }
  }

  /** The menu at the top of the screen on macOS. Windows does not need one. */
  function setAppMenu() {
    if (process.platform !== 'darwin') return Menu.setApplicationMenu(null)
    const t = text()
    /** @type {Electron.MenuItemConstructorOptions[]} */
    const items = [
      { label: t.menuAbout, click: () => main.open('about') },
      { type: 'separator' },
      { label: t.menuSettings, accelerator: 'Command+,', click: () => main.open('settings') },
      { type: 'separator' },
      { role: 'hide' },
      { role: 'hideOthers' },
      { type: 'separator' },
      { label: t.menuQuit, accelerator: 'Command+Q', click: () => app.quit() },
    ]
    /** @type {Electron.MenuItemConstructorOptions[]} */
    const template = [
      { role: 'appMenu', submenu: items },
      { role: 'editMenu' },
      { role: 'windowMenu' },
    ]
    if (!app.isPackaged) template.push({ role: 'viewMenu' }) // reload and developer tools
    Menu.setApplicationMenu(Menu.buildFromTemplate(template))
  }

  // ---- Models and engines

  /** Ids of the best models for this computer and the chosen languages. */
  function recommendedModels() {
    const { catalogue, ready } = state.models
    const { language, target, uiLanguage } = state.settings
    // Somebody without a model needs one that downloads with a click. Later the best one is enough.
    const pick = (/** @type {ModelRole} */ role, /** @type {string} */ code) =>
      (ready[role] ? bestFor : recommended)(role, memory, code, catalogue)?.id ?? ''
    return {
      speech: pick('speech', language),
      translation: pick('translation', target === 'none' ? uiLanguage : target),
    }
  }

  /** The models somebody needs who just wants to start. */
  function neededModels() {
    const { settings, models } = state
    const roles = /** @type {ModelRole[]} */ (
      needsTranslation(settings.language, settings.target) ? ['speech', 'translation'] : ['speech']
    )
    return roles.filter((role) => !models.ready[role]).map((role) => models.recommended[role])
  }

  /** Gets the newest models.json. The app does this only when somebody asks. */
  async function updateList() {
    const data = await fetchJson(onMain('models.json'), request).catch((error) => {
      console.error('model list:', error)
      return null
    })
    if (!data) return 'no connection'
    const newest = readList(data)
    if (!newest) return 'too new'
    const { catalogue, installed } = state.models
    const models = keepOwned(newest, catalogue, [...installed.map((m) => m.id), ...running.keys()])
    saveList(listFile, models)
    store.known = models
    update({ models: { ...state.models, catalogue: models } })
    await checkModels()
    const isNew = (/** @type {CatalogueModel} */ m) => !catalogue.some((c) => c.sha256 === m.sha256)
    return models.filter(isNew).map((m) => m.name)
  }

  /** @type {Map<string, AbortController>} */
  const running = new Map()
  /** @param {unknown} id */
  async function startDownload(id) {
    const model = state.models.catalogue.find((m) => m.id === id)
    if (!model?.url || running.has(model.id)) return
    const { url, size, sha256, role } = model
    const file = fileNameOf(url)
    const stopper = new AbortController()
    running.set(model.id, stopper)
    let received = 0
    let shownAt = 0
    const show = (/** @type {Download | null} */ next) => {
      const { [model.id]: _old, ...others } = state.models.downloads
      const downloads = next ? { ...others, [model.id]: next } : others
      update({ models: { ...state.models, downloads } })
    }
    show({ received, size, problem: null })
    try {
      await download({
        url,
        size,
        sha256,
        file: path.join(store.folder, file),
        signal: stopper.signal,
        request,
        onProgress(bytes) {
          received = bytes
          if (Date.now() - shownAt < 300) return
          shownAt = Date.now()
          show({ received, size, problem: null })
        },
      })
      show(null)
      if (role === 'translation') change({ translationModel: file })
      // When no other model knew the language this one is used anyway, and the choice for the other
      // languages stays as it was.
      else if (state.models.ready.speech && knows(model, state.settings.language)) {
        change({ speechModel: file })
      }
      await checkModels()
    } catch (error) {
      if (stopper.signal.aborted) show(null)
      else {
        console.error('download:', error)
        const problem = error instanceof DownloadError ? error.reason : 'no connection'
        show({ received, size, problem })
      }
    } finally {
      running.delete(model.id)
    }
  }

  let checking = false
  let checkAgain = false
  async function checkModels() {
    checkAgain = checking
    if (checking) return
    checking = true
    try {
      const { speechModel: speech, translationModel: translation, language } = state.settings
      const found = await store.scan({ speech, translation, language })
      update({ models: { ...state.models, ...found, checking: false } })
      await loadEngines()
    } finally {
      checking = false
    }
    if (checkAgain) await checkModels()
  }

  /** @param {Model} model */
  function speechEngine({ kind, path: model }) {
    return kind === 'conformer'
      ? new ConformerEngine({ program: program('conformer-cli'), model })
      : new SpeechEngine({ program: program('whisper-server'), model })
  }

  /** @param {Model} model */
  function translationEngine({ kind, prompt, path: model }) {
    return kind === 'voxnexus'
      ? new TranslationEngine({ program: program('voxnexus-mt-cli'), model })
      : new ChatTranslationEngine({ program: program('llama-server'), model, kind, prompt })
  }

  async function loadEngines() {
    const { language, target } = state.settings
    const { speech, translation } = state.models.ready
    const isNeeded = needsTranslation(language, target)
    if (!speech || (isNeeded && !translation)) {
      stopEngines()
      update({ engines: 'waiting for models' })
      return
    }
    // Captions need no translation model. One that is already loaded may stay.
    const model = isNeeded ? translation : null
    const old = engines?.speech.model === speech.path ? engines : null
    if (old && (!model || old.translationPath === model.path)) {
      void old.session.change(language, target)
      return
    }
    const key = `${speech.path}\n${model?.path}`
    if (key === failedKey) return

    if (old && model) return changeTranslation(old, model, key)
    startWhenReady ||= state.listening
    stopEngines()
    update({ engines: 'loading' })
    const next = {
      speech: speechEngine(speech),
      translation: model && translationEngine(model),
      translationPath: model?.path,
    }
    const session = new Session({
      transcriber: next.speech,
      translator: next.translation,
      emit(event) {
        if (event.type === 'line') {
          lines.push(event.line)
          if (!state.unsaved) update({ unsaved: true })
        }
        if (event.type === 'error') console.error('session:', event.message)
        send(event)
      },
    })
    const current = { ...next, session }
    engines = current
    try {
      // Load everything before the first word, or the first line arrives seconds late.
      await Promise.all([
        next.speech.start(),
        isNeeded && next.translation?.translate('OK.', language, target),
      ])
      if (engines !== current) return // another model was chosen while this one was loading
      await session.begin(state.settings.language, state.settings.target)
      failedKey = ''
      update({ engines: 'ready' })
      if (startWhenReady) runInSubtitles('turnOn')
    } catch (error) {
      if (engines !== current) return
      console.error('engines:', error)
      failedKey = key
      stopEngines()
      update({ engines: 'failed' })
    }
    startWhenReady = false
  }

  /**
   * Loads another translation model without stopping to listen. Until it is ready the old one, or
   * captions, continue.
   * @param {NonNullable<typeof engines>} current @param {Model} model @param {string} key
   */
  async function changeTranslation(current, model, key) {
    if (current.loading === model.path) return // it will use the newest settings when it is ready
    current.loading = model.path
    const next = translationEngine(model)
    const isWanted = () => engines === current && current.loading === model.path
    try {
      const { language, target } = state.settings
      if (needsTranslation(language, target)) await next.translate('OK.', language, target)
      if (!isWanted()) return next.stop()
      const old = current.translation
      current.translation = next
      current.translationPath = model.path
      current.loading = undefined
      failedKey = ''
      await current.session.change(state.settings.language, state.settings.target, next)
      old?.stop()
    } catch (error) {
      next.stop()
      if (!isWanted()) return
      console.error('translation:', error)
      failedKey = key
      stopEngines()
      update({ engines: 'failed' })
    }
  }

  function stopEngines() {
    engines?.speech.stop()
    engines?.translation?.stop()
    engines = null
  }

  // ---- Start and stop

  /** Runs as if the user clicked, because capturing sound needs a click. @param {'turnOn' | 'turnOff'} name */
  function runInSubtitles(name) {
    void subtitles.window.webContents.executeJavaScript(`window.${name}()`, true)
  }

  function toggle() {
    if (state.listening) {
      runInSubtitles('turnOff')
      subtitles.window.hide()
    } else if (state.engines === 'waiting for models') main.open()
    else {
      subtitles.window.showInactive()
      if (state.engines === 'loading') startWhenReady = true
      else runInSubtitles('turnOn')
    }
  }

  // ---- Transcript

  async function save() {
    const defaultPath = path.join(
      app.getPath('documents'),
      `subtitles-${day(lines[0]?.at ?? Date.now())}.txt`,
    )
    const { filePath } = await dialog.showSaveDialog({
      defaultPath,
      filters: [{ name: 'Text', extensions: ['txt'] }],
    })
    if (!filePath) return false
    fs.writeFileSync(filePath, toText(lines))
    update({ unsaved: false })
    return true
  }

  async function clear() {
    const t = text()
    if (state.unsaved) {
      const { response } = await dialog.showMessageBox({
        message: t.clearTitle,
        detail: t.clearText,
        buttons: [t.clear, t.cancel],
        defaultId: 1,
        cancelId: 1,
      })
      if (response !== 0) return false
    }
    lines = []
    update({ unsaved: false })
    send({ type: 'cleared' })
    return true
  }

  // ---- New versions of the app

  const canReplaceItself = app.isPackaged && process.platform === 'darwin'
  const bundle = path.resolve(process.execPath, '../../..') // SarDam.app
  const updates = new Updates({
    version: state.version,
    folder: path.join(app.getPath('userData'), 'update'),
    app: canReplaceItself ? bundle : null,
    request,
    onChange: (next) => update({ update: next }),
  })

  let checkedAt = 0
  /** Looks for a new version of the app, and for addresses that changed in settings.json. */
  async function askGitHub() {
    const settings = fetchJson(onMain('settings.json'), request).then(
      (data) => update({ links: readLinks(data) }),
      (error) => console.error('settings:', error),
    )
    const [answer] = await Promise.all([updates.check(), settings])
    if (answer !== 'no connection') checkedAt = Date.now()
    return answer
  }

  /**
   * Called often, and asks only every 6 hours. One long timer would stand still while the computer
   * sleeps, and without a connection it would wait another 6 hours.
   */
  async function checkInBackground() {
    if (!state.settings.checkUpdates) return
    if (Date.now() - checkedAt >= 6 * 60 * MINUTE) await askGitHub()
    const version = state.update?.releases[0].version
    // Opens a window only once for each version, and never while somebody reads subtitles.
    if (!version || version === state.settings.announced || state.listening) return
    change({ announced: version })
    main.open('update', { quietly: true })
  }

  async function installUpdate() {
    if (updates.current?.step !== 'ready' || !(await mayClose())) return
    updates.installing()
    if (state.listening) runInSubtitles('turnOff')
    try {
      if (!canReplaceItself) throw new Error('only the packaged app can replace itself')
      reopenAfterQuit(bundle, await replaceApp(updates.file, bundle))
      await updates.clear().catch((error) => console.error('update files:', error))
    } catch (error) {
      console.error('replace:', error)
      // Without the installer the user could not do the last step by hand.
      if (updates.useInstaller()) return void updates.download()
      await dialog.showMessageBox({ message: text().replaceTitle, detail: text().replaceText })
      await shell.openPath(updates.file)
    }
    closing = true
    app.quit()
  }

  // ---- What the windows may ask for. Every message is checked for the right sender.

  /** @param {string} prefix @param {() => WebContents | undefined} from */
  const channel = (prefix, from) => ({
    /** @param {Record<string, (...args: any[]) => void>} handlers */
    on(handlers) {
      for (const [name, handler] of Object.entries(handlers)) {
        ipcMain.on(`${prefix}:${name}`, (/** @type {IpcMainEvent} */ event, ...args) => {
          if (event.sender === from()) handler(...args)
        })
      }
    },
    /** @param {Record<string, (...args: any[]) => unknown>} handlers */
    handle(handlers) {
      for (const [name, handler] of Object.entries(handlers)) {
        ipcMain.handle(`${prefix}:${name}`, (/** @type {IpcMainInvokeEvent} */ event, ...args) => {
          if (event.sender !== from()) throw new Error('unknown sender')
          return handler(...args)
        })
      }
    },
  })
  /** @param {unknown} sound @returns {sound is ArrayBuffer} */
  const isReady = (sound) =>
    state.engines === 'ready' && sound instanceof ArrayBuffer && sound.byteLength <= MAX_SOUND

  const fromSubtitles = channel('subtitles', () => subtitles.window.webContents)
  fromSubtitles.handle({
    state: () => state,
    begin: () => engines?.session.begin(state.settings.language, state.settings.target),
    askForMicrophone: () =>
      process.platform === 'darwin' ? systemPreferences.askForMediaAccess('microphone') : true,
    settle: (box) => subtitles.settle(box),
  })
  fromSubtitles.on({
    change,
    partial: (pcm) => isReady(pcm) && engines?.session.partial(new Int16Array(pcm)),
    speech: (pcm, reason) =>
      isReady(pcm) && engines?.session.speech({ pcm: new Int16Array(pcm), reason }),
    quiet: () => engines?.session.quiet(),
    listening: (on) => update({ listening: on === true }),
    openPrivacySettings: (source) =>
      shell.openExternal(source === 'microphone' ? PRIVACY.microphone : PRIVACY.system),
    openMainWindow: () => main.open(),
    hide: () => subtitles.window.hide(),
    catchMouse: (yes) => subtitles.catchMouse(yes === true),
    dragStart: () => subtitles.dragStart(),
    dragMove: (dx, dy) => subtitles.dragMove(Number(dx) || 0, Number(dy) || 0),
  })

  /** Opens a web page from a fixed list, never an address that a page sends. @param {Record<string, string>} pages @param {unknown} name */
  const open = (pages, name) => {
    if (typeof name === 'string' && Object.hasOwn(pages, name)) void shell.openExternal(pages[name])
  }

  const fromMain = channel('main', () => main.window?.webContents)
  fromMain.handle({
    state: () => state,
    lines: () => lines,
    save,
    clear,
    updateList,
    onlineLocales: () =>
      locales.online().catch((error) => {
        console.error('languages:', error)
        return null
      }),
    async fetchLocale(code) {
      if (!isLocaleCode(code)) return false
      try {
        await locales.fetch(code)
      } catch (error) {
        console.error('language:', error)
        if (!locales.codes.includes(code)) return false
      }
      change({ uiLanguage: code })
      return true
    },
    checkUpdate: async () => {
      const answer = await askGitHub()
      // The page shows it now, so the window does not have to open for it again.
      if (state.update) change({ announced: state.update.releases[0].version })
      return answer
    },
    async chooseModel() {
      const { filePaths } = await dialog.showOpenDialog({
        properties: ['openFile'],
        filters: [{ name: 'Models', extensions: ['bin', 'gguf'] }],
      })
      if (!filePaths[0]) return null
      update({ models: { ...state.models, checking: true } })
      const file = path.basename(filePaths[0])
      const added = await store.add(filePaths[0]).catch((error) => {
        console.error('add model:', error)
        return /** @type {const} */ ('incomplete')
      })
      // Somebody who adds a model wants to use it.
      if (typeof added !== 'string') {
        change(added.role === 'speech' ? { speechModel: file } : { translationModel: file })
      }
      await checkModels()
      return typeof added === 'string' ? { file, problem: added } : null
    },
  })
  fromMain.on({
    change,
    toggleListening: toggle,
    openModelsFolder: () => shell.openPath(store.folder),
    openLink: (name) => open(state.links, name),
    openModelPage: (id) =>
      open(Object.fromEntries(state.models.catalogue.map((m) => [m.id, m.page])), id),
    openContributor: (name) =>
      open(
        Object.fromEntries(
          contributors.people.map(({ github }) => [github, `https://github.com/${github}`]),
        ),
        name,
      ),
    downloadUpdate: () => void updates.download(),
    stopUpdate: () => updates.stop(),
    installUpdate: () => void installUpdate(),
    download: (ids) => Array.isArray(ids) && ids.forEach((id) => void startDownload(id)),
    stopDownload: (id) => running.get(id)?.abort(),
  })

  // ---- Start, and quit

  subtitles.window.once('ready-to-show', () => subtitles.window.showInactive())
  subtitles.window.loadURL(`${ORIGIN}/renderer/subtitles.html`)
  menuBar.paint(state)
  setAppMenu()
  void checkModels().then(() => state.engines === 'waiting for models' && main.open())

  app.on('activate', () => main.open()) // the Dock icon
  app.on('second-instance', () => main.open())
  app.on('window-all-closed', () => {}) // the menu bar icon keeps the app running

  if (app.isPackaged) {
    setTimeout(checkInBackground, 5000)
    setInterval(checkInBackground, 15 * MINUTE)
  }

  let closing = false
  /** Asks what to do with lines that are not saved. @returns {Promise<boolean>} false to stay open. */
  async function mayClose() {
    if (!state.unsaved) return true
    const t = text()
    const answer = dialog.showMessageBoxSync({
      message: t.quitTitle,
      detail: t.quitText,
      buttons: [t.save, t.dontSave, t.cancel],
      defaultId: 0,
      cancelId: 2,
    })
    return answer === 0 ? save() : answer === 1
  }
  app.on('before-quit', (event) => {
    if (closing || !state.unsaved) return
    event.preventDefault()
    void mayClose().then((yes) => {
      if (!yes) return
      closing = true
      app.quit()
    })
  })
  app.on('quit', stopEngines)
}

/** Pages may use sound and nothing else, and may not open or go to any other page. */
function allowOnlyOurPages() {
  const web = webSession.defaultSession
  const allowed = ['media', 'display-capture']
  web.setPermissionRequestHandler((contents, permission, answer) =>
    answer(allowed.includes(permission) && contents.getURL().startsWith(`${ORIGIN}/`)),
  )
  web.setPermissionCheckHandler(
    (_contents, permission, origin) => permission === 'media' && origin.startsWith(ORIGIN),
  )
  // The video is our own window, and the page drops it at once. Asking for the screen would need another permission.
  web.setDisplayMediaRequestHandler((request, answer) =>
    answer(request.frame ? { video: request.frame, audio: 'loopback' } : {}),
  )
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (event) => event.preventDefault())
  })
}
