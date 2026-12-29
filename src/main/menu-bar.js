/** @import { AppState, Settings } from '../shared/types.js' */
import { Menu, Tray, app, nativeImage } from 'electron'
import path from 'node:path'
import { LANGUAGES, TARGETS } from '../shared/languages.js'
import { STRINGS, languageList, languageName } from '../shared/strings.js'

/**
 * @typedef {object} Actions
 * @property {() => AppState} state
 * @property {() => void} toggle
 * @property {() => boolean} isShown
 * @property {(show: boolean) => void} show
 * @property {() => void} openMain
 * @property {() => void} openUpdate
 * @property {(settings: Partial<Settings>) => void} change
 */

/** @param {string} name */
function icon(name) {
  const image = nativeImage.createFromPath(
    path.join(import.meta.dirname, `../assets/${name}Template.png`),
  )
  image.setTemplateImage(true)
  return image
}

/** The menu bar icon (system tray on Windows). One click starts or stops, a right click opens the menu. */
export class MenuBar {
  /** @param {Actions} actions */
  constructor(actions) {
    this.icons = { off: icon('off'), on: icon('on') }
    this.tray = new Tray(this.icons.off)
    this.tray.setIgnoreDoubleClickEvents(true) // otherwise a fast second click is lost
    this.tray.on('click', actions.toggle)
    this.tray.on('right-click', () => this.tray.popUpContextMenu(this.#menu(actions)))
  }

  /** @param {Actions} actions */
  #menu({ state, toggle, isShown, show, openMain, openUpdate, change }) {
    const { listening, settings, update } = state()
    const t = STRINGS[settings.uiLanguage]
    const { uiLanguage, language, target } = settings
    const radio = /** @type {const} */ ('radio')
    const spoken = languageList(LANGUAGES, uiLanguage).map(({ code, name }) => ({
      label: name,
      type: radio,
      checked: language === code,
      click: () => change({ language: code }),
    }))
    const targets = languageList(TARGETS, uiLanguage).map(({ code, name }) => ({
      label: name,
      type: radio,
      checked: target === code,
      click: () => change({ target: code }),
    }))
    const none = {
      label: t.captionsOnly,
      type: radio,
      checked: target === 'none',
      click: () => change({ target: 'none' }),
    }
    const targetName = target === 'none' ? t.captionsOnly : languageName(target, uiLanguage)
    /** @type {Electron.MenuItemConstructorOptions[]} */
    const news = update
      ? [
          { label: `${t.newVersion} ${update.releases[0].version}…`, click: openUpdate },
          { type: 'separator' },
        ]
      : []
    return Menu.buildFromTemplate([
      ...news,
      { label: listening ? t.menuStop : t.menuStart, click: toggle },
      { label: isShown() ? t.menuHide : t.menuShow, click: () => show(!isShown()) },
      { label: t.menuMain, click: openMain },
      { type: 'separator' },
      { label: `${t.spokenLanguage}: ${languageName(language, uiLanguage)}`, submenu: spoken },
      { label: `${t.translateTo}: ${targetName}`, submenu: [none, ...targets] },
      { type: 'separator' },
      { label: t.menuQuit, click: () => app.quit() },
    ])
  }

  /** @param {AppState} state */
  paint({ listening, settings }) {
    const t = STRINGS[settings.uiLanguage]
    this.tray.setImage(listening ? this.icons.on : this.icons.off)
    this.tray.setToolTip(listening ? t.menuOn : t.menuOff)
  }
}
