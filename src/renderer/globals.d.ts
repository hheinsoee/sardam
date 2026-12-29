import type { SubtitleBridge } from '../shared/types.js'

declare global {
  interface Window {
    /** Added by the preload script. The main window casts it to MainBridge. */
    bridge: SubtitleBridge
    turnOn(): Promise<void>
    turnOff(): void
  }
}
