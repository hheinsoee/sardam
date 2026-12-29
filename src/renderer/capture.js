/** @import { AudioSource, Segment } from '../shared/types.js' */
import { FRAME, Segmenter } from '../core/segmenter.js'

/** While someone speaks, the sound so far is sent again this often (1.2 s). */
const PARTIAL_EVERY = 60
const PARTIAL_FROM = 100

/** Why the sound could not be opened: people need different help for each. */
export class SourceError extends Error {
  /** @param {'denied' | 'failed'} reason */
  constructor(reason) {
    super(reason)
    this.reason = reason
  }
}

const WORKLET = `registerProcessor('frames', class extends AudioWorkletProcessor {
  constructor() { super(); this.frame = new Float32Array(${FRAME}); this.n = 0 }
  process([input]) {
    for (const v of input[0] ?? []) {
      this.frame[this.n++] = v
      if (this.n === ${FRAME}) { this.port.postMessage(this.frame); this.frame = new Float32Array(${FRAME}); this.n = 0 }
    }
    return true
  }
})`

/** @param {AudioSource} source @param {string} microphoneId */
async function openTrack(source, microphoneId) {
  const isMicrophone = source === 'microphone'
  // The processing is made for a person's voice in a call. It helps a microphone and harms computer sound.
  const processing = {
    echoCancellation: false,
    noiseSuppression: isMicrophone,
    autoGainControl: isMicrophone,
  }
  const deviceId = microphoneId ? { exact: microphoneId } : undefined
  try {
    const stream = isMicrophone
      ? await navigator.mediaDevices.getUserMedia({ audio: { ...processing, deviceId } })
      : await navigator.mediaDevices.getDisplayMedia({ audio: processing, video: true })
    for (const video of stream.getVideoTracks()) video.stop()
    const [track] = stream.getAudioTracks()
    if (!track) throw new SourceError('failed')
    // macOS gives no error when the user refuses. The track has simply ended already.
    if (track.readyState === 'ended') throw new SourceError('denied')
    return track
  } catch (error) {
    if (error instanceof SourceError) throw error
    const isDenied = error instanceof DOMException && error.name === 'NotAllowedError'
    throw new SourceError(isDenied ? 'denied' : 'failed')
  }
}

/**
 * Starts listening. Returns a function that stops it.
 * @param {object} options
 * @param {AudioSource} options.source
 * @param {string} options.microphoneId
 * @param {(segment: Segment) => void} options.onSegment
 * @param {(pcm: Int16Array) => void} options.onPartial The segment that is still being spoken.
 * @param {() => void} options.onQuiet
 * @param {(peak: number) => void} options.onLevel Every 0.1 s, from 0 to 1.
 * @param {() => void} options.onLost The device was unplugged, or the system ended the capture.
 */
export async function listen(options) {
  const track = await openTrack(options.source, options.microphoneId)
  const segmenter = new Segmenter(options.onSegment, options.onQuiet)
  const context = new AudioContext({ sampleRate: 16000 })
  const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }))
  await context.audioWorklet.addModule(url)
  URL.revokeObjectURL(url)
  const node = new AudioWorkletNode(context, 'frames', {
    numberOfOutputs: 0,
    channelCount: 1,
    channelCountMode: 'explicit',
  })
  let sincePartial = 0
  let sinceLevel = 0
  let peak = 0
  node.port.onmessage = (/** @type {MessageEvent<Float32Array>} */ { data }) => {
    segmenter.push(data)
    for (const v of data) peak = Math.max(peak, Math.abs(v))
    if (++sinceLevel === 5) {
      options.onLevel(peak)
      sinceLevel = peak = 0
    }
    const isLong = segmenter.active && segmenter.frames.length >= PARTIAL_FROM
    if (++sincePartial >= PARTIAL_EVERY && isLong) {
      sincePartial = 0
      options.onPartial(segmenter.snapshot())
    }
  }
  context.createMediaStreamSource(new MediaStream([track])).connect(node)
  const stop = () => {
    track.onended = null
    node.port.onmessage = null
    track.stop()
    segmenter.finish()
    void context.close()
  }
  track.onended = () => {
    stop()
    options.onLost()
  }
  return stop
}
