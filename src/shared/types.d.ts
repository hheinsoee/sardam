// The contract between the parts. Keep docs/architecture.md in step with this file.
import type { LanguageCode, TargetCode } from './languages.js'
import type { LINKS } from './links.js'
import type { UiLanguage } from './strings.js'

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
  uiLanguage: UiLanguage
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
}

export type ModelRole = 'speech' | 'translation'
export type ModelProblem = 'incomplete' | 'unsupported'
/** Which program runs a model, and how it wants to be asked. */
export type ModelKind = 'whisper' | 'voxnexus' | 'translategemma' | 'chat'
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
  /** Why somebody would choose it. English is shown where a translation is missing. */
  about: { en: string } & Partial<Record<UiLanguage, string>>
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
  /** By role: the id of the model that suits this computer best. */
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
  openLink(name: keyof typeof LINKS): void
  toggleListening(): void
  save(): Promise<boolean>
  clear(): Promise<boolean>
  onEvent(handler: (event: SubtitleEvent | { type: 'cleared' } | { type: 'about' }) => void): void
}
