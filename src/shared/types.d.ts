// The contract between the parts. Keep docs/architecture.md in step with this file.
import type { LanguageCode, TargetCode } from './languages.js'
import type { Links } from '../core/links.js'
import type en from '../../locales/en.json' with { type: 'json' }

/** Every text the user sees, by key. The keys are those of locales/en.json. */
export type Texts = (typeof en)['texts']
/** One file of locales/. */
export interface Locale {
  /** The language in its own words. */
  name: string
  texts: Texts
  /** Names of languages, where the system does not know them in this language. */
  languages: Partial<Record<string, string>>
}
export interface LocaleChoice {
  code: string
  name: string
}

export type AudioSource = 'system' | 'microphone'

/** One stretch of speech. 16 kHz, mono. */
export interface Segment {
  pcm: Int16Array
  /** 'too long' means the sound was cut while the person was still speaking. */
  reason: 'pause' | 'too long'
}

/** One row of the transcript. */
export interface Line {
  id: number
  /** Epoch milliseconds. */
  at: number
  language: LanguageCode
  original: string
  /** null when only captions were asked for. */
  target: TargetCode | null
  /** null without a target, and when the translation failed. The original is always shown. */
  translation: string | null
}

export interface Transcriber {
  transcribe(pcm: Int16Array, language: LanguageCode): Promise<string>
}
export interface Translator {
  translate(text: string, from: LanguageCode, to: TargetCode): Promise<string>
}

export interface Settings {
  /** The language of the app itself: a standard code (BCP 47) with a file in locales/. */
  uiLanguage: string
  /** Colours of the main window. The subtitles are always light on dark, to be readable on any video. */
  theme: 'system' | 'light' | 'dark'
  /** What people speak. */
  language: LanguageCode
  /** What they are translated into. 'none' shows captions in the spoken language. */
  target: TargetCode | 'none'
  /** File names of the models to use. Empty means the best one that is installed. */
  speechModel: string
  translationModel: string
  source: AudioSource
  /** Empty means the computer's default microphone. */
  microphoneId: string
  textSize: number
  width: number
  showOriginal: boolean
  place: { x: number; y: number; anchor: 'top' | 'bottom' } | null
  /** Look for a new version every 6 hours. */
  checkUpdates: boolean
  /** The newest version this person was told about, so the window opens for it only once. */
  announced: string
}

/** One entry of releases.json. */
export interface Release {
  version: string
  date: string
  /** English is shown where a translation is missing. */
  changes: { en: string[] } & Partial<Record<string, string[]>>
  /** By kind of computer, such as 'darwin-arm64'. Missing until the installers are online. */
  files?: Record<string, { size: number; sha256: string; patch?: Patch }>
}
/** Only what changed since version `from`, for the Update button. */
export interface Patch {
  from: string
  size: number
  sha256: string
}
/** A new version of the app. */
export interface Update {
  /** Everything newer than this version, newest first. */
  releases: Release[]
  step: 'new' | 'downloading' | 'ready' | 'installing'
  received: number
  /** What has to be downloaded: the changes, or the whole installer. */
  size: number
  problem: Download['problem']
}
export interface Contributor {
  name: string
  /** Their name on GitHub. */
  github: string
}

export type ModelRole = 'speech' | 'translation'
export type ModelProblem = 'incomplete' | 'unsupported'
/** Which program runs a model, and how it wants to be asked. */
export type ModelKind = 'whisper' | 'conformer' | 'voxnexus' | 'translategemma' | 'chat'
/** One entry of models.json. */
export interface CatalogueModel {
  id: string
  role: ModelRole
  kind: ModelKind
  name: string
  licence: string
  size: number
  sha256: string
  /** Memory it needs while running, in GB. */
  memory: number
  /** Where the app downloads it. Missing when people must accept something on the page first. */
  url?: string
  page: string
  /** What to ask a chat model, with {source}, {target} and {text}. */
  prompt?: string
  /** For a speech model that knows only some languages: their codes. Whisper knows all of them. */
  languages?: LanguageCode[]
  /** Codes of the languages it was tried with and is good at. For speech what is spoken, else the target. */
  recommend_lang?: string[]
  /** Codes of spoken languages it was tried with and is useless for. The app never uses it for them. */
  avoid_lang?: string[]
  /** Why somebody would choose it. English is shown where a translation is missing. */
  about: { en: string } & Partial<Record<string, string>>
}
/** A model file on this computer. */
export interface Model {
  /** Its entry in models.json, or null for a model that somebody added themselves. */
  id: string | null
  role: ModelRole
  kind: ModelKind
  name: string
  file: string
  path: string
  size: number
  prompt?: string
  languages?: LanguageCode[]
  avoid_lang?: string[]
}
export interface Download {
  received: number
  size: number
  problem: 'no space' | 'no connection' | 'damaged' | null
}
export interface ModelState {
  catalogue: CatalogueModel[]
  installed: Model[]
  /** The model in use for each role, or null when it still has to be added. */
  ready: Record<ModelRole, Model | null>
  /** By role: the id of the best model for this computer and the chosen language, or empty. */
  recommended: Record<ModelRole, string>
  /** What the one big button downloads. Empty when nothing is missing. */
  needed: string[]
  /** By id: what is being downloaded now, or why the last try stopped. */
  downloads: Record<string, Download>
  checking: boolean
  /** Files in the folder that cannot be used. */
  problems: { file: string; problem: ModelProblem }[]
}

export type EngineState = 'waiting for models' | 'loading' | 'ready' | 'failed'

/** Everything the windows need to draw themselves. */
export interface AppState {
  version: string
  settings: Settings
  /** The texts of the chosen language. */
  locale: Locale
  /** The languages of the app that are on this computer. */
  locales: LocaleChoice[]
  contributors: Contributor[]
  /** The web pages behind the buttons, by name. */
  links: Links
  /** null when this is the newest version, or nobody has looked yet. */
  update: Update | null
  models: ModelState
  engines: EngineState
  listening: boolean
  /** True when there are lines that have not been saved. */
  unsaved: boolean
}

export type SubtitleEvent =
  | { type: 'state'; state: AppState }
  | { type: 'line'; line: Line }
  | { type: 'held'; text: string }
  | { type: 'behind'; behind: boolean }
  | { type: 'error'; message: string }

/** What the subtitle window may ask the main process to do. */
export interface SubtitleBridge {
  state(): Promise<AppState>
  change(settings: Partial<Settings>): void
  begin(): Promise<void>
  partial(pcm: ArrayBuffer): void
  speech(pcm: ArrayBuffer, reason: Segment['reason']): void
  quiet(): void
  listening(on: boolean): void
  askForMicrophone(): Promise<boolean>
  openPrivacySettings(source: AudioSource): void
  openMainWindow(): void
  hide(): void
  catchMouse(yes: boolean): void
  dragStart(): void
  dragMove(dx: number, dy: number): void
  settle(plate: { x: number; y: number; width: number; height: number }): Promise<'top' | 'bottom'>
  onEvent(handler: (event: SubtitleEvent) => void): void
}

export type MainView = 'settings' | 'about' | 'update'
/** What the main window may ask the main process to do. */
export interface MainBridge {
  state(): Promise<AppState>
  lines(): Promise<Line[]>
  change(settings: Partial<Settings>): void
  chooseModel(): Promise<{ file: string; problem: ModelProblem } | null>
  download(ids: string[]): void
  stopDownload(id: string): void
  openModelsFolder(): void
  openModelPage(id: string): void
  /** Fetches the newest models.json. The answer is the names of the new models, or why it failed. */
  updateList(): Promise<string[] | 'no connection' | 'too new'>
  /** The languages of the app on GitHub, or null without a connection. */
  onlineLocales(): Promise<LocaleChoice[] | null>
  /** Gets the newest texts and uses them. False when that failed. */
  fetchLocale(code: string): Promise<boolean>
  checkUpdate(): Promise<'new' | 'newest' | 'no connection'>
  downloadUpdate(): void
  stopUpdate(): void
  installUpdate(): void
  openContributor(github: string): void
  openLink(name: keyof Links): void
  toggleListening(): void
  save(): Promise<boolean>
  clear(): Promise<boolean>
  onEvent(
    handler: (
      event: SubtitleEvent | { type: 'cleared' } | { type: 'open'; view: MainView },
    ) => void,
  ): void
}
