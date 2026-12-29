import fs from 'node:fs/promises'

const CHUNK = 4 << 20
/** The number of bytes of each fixed-size GGUF value. 8 is text and 9 is a list. @type {Record<number, number>} */
const SIZES = { 0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8 }

/**
 * Reads what a GGUF file says about itself. `complete` is false when the file ends too early, as an
 * interrupted download does.
 * @param {string} file
 */
export async function readGguf(file) {
  const handle = await fs.open(file)
  const { size } = await handle.stat()
  let buffer = Buffer.alloc(0)
  let at = 0
  let read = 0
  /** @param {number} n */
  async function take(n) {
    if (n > size) throw new RangeError('too long')
    while (buffer.length - at < n) {
      const more = Buffer.alloc(Math.max(CHUNK, n))
      const { bytesRead } = await handle.read(more, 0, more.length, read)
      if (!bytesRead) throw new RangeError('the file ends too early')
      read += bytesRead
      buffer = Buffer.concat([buffer.subarray(at), more.subarray(0, bytesRead)])
      at = 0
    }
    at += n
    return buffer.subarray(at - n, at)
  }
  // Most values are already in memory, and a list can have 250,000 of them, so only wait when needed.
  const has = (/** @type {number} */ n) => buffer.length - at >= n
  const u32 = async () =>
    has(4) ? buffer.readUInt32LE((at += 4) - 4) : (await take(4)).readUInt32LE()
  const u64 = async () =>
    Number(has(8) ? buffer.readBigUInt64LE((at += 8) - 8) : (await take(8)).readBigUInt64LE())
  const text = async () => (await take(await u64())).toString('utf8')
  /** @param {number} type @returns {Promise<string | number | null>} */
  async function value(type) {
    if (type === 8) return text()
    if (type === 9) {
      const item = await u32()
      const count = await u64()
      if (SIZES[item]) await take(count * SIZES[item])
      else for (let i = 0; i < count; i++) await value(item)
      return null
    }
    if (!SIZES[type]) throw new Error('unknown value')
    const bytes = await take(SIZES[type])
    return bytes.length <= 4 ? bytes.readUIntLE(0, bytes.length) : null
  }

  /** @type {Record<string, string | number | null>} */
  const about = {}
  let complete = false
  try {
    await take(8) // "GGUF" and the version
    const tensors = await u64()
    const values = await u64()
    for (let i = 0; i < values; i++) {
      const key = await text()
      about[key] = await value(await u32())
    }
    let last = 0
    for (let i = 0; i < tensors; i++) {
      await text()
      const dimensions = await u32()
      await take(dimensions * 8 + 4)
      last = Math.max(last, await u64())
    }
    complete = size > read - (buffer.length - at) + last
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
  } finally {
    await handle.close()
  }
  const string = (/** @type {string} */ key) => (typeof about[key] === 'string' ? about[key] : '')
  return {
    complete,
    architecture: string('general.architecture'),
    name: string('general.name'),
    template: string('tokenizer.chat_template'),
    parts: Number(about['split.count'] ?? 1),
  }
}
