const HOME = 'https://raw.githubusercontent.com/hheinsoee/sardam/main'

/** @typedef {(url: string, init: RequestInit) => Promise<Response>} Request */

/**
 * Reads a file from the main branch of our repository. Check the content before using it.
 * @param {'models.json' | 'releases.json'} name @param {Request} request
 * @param {number} [pause] Milliseconds to wait before another try.
 * @returns {Promise<unknown>}
 */
export async function fetchJson(name, request, pause = 1000) {
  for (let tries = 1; ; tries++) {
    try {
      const signal = AbortSignal.timeout(15_000)
      const response = await request(`${HOME}/${name}`, { cache: 'no-store', signal })
      if (!response.ok) throw new Error(`the server answered ${response.status}`)
      return await response.json()
    } catch (error) {
      if (tries === 3) throw error
      await new Promise((done) => setTimeout(done, pause))
    }
  }
}
