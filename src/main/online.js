/** @typedef {(url: string, init: RequestInit) => Promise<Response>} Request */

/** The address of a file on the main branch of our repository. @param {string} file */
export const onMain = (file) => `https://raw.githubusercontent.com/hheinsoee/sardam/main/${file}`
/** Answers with the names of the files in locales/. */
export const LOCALES_ON_GITHUB =
  'https://api.github.com/repos/hheinsoee/sardam/contents/locales?ref=main'

/**
 * Reads JSON from the internet. Check the content before using it.
 * @param {string} url @param {Request} request
 * @param {number} [pause] Milliseconds to wait before another try.
 * @returns {Promise<unknown>}
 */
export async function fetchJson(url, request, pause = 1000) {
  for (let tries = 1; ; tries++) {
    try {
      const signal = AbortSignal.timeout(15_000)
      const response = await request(url, { cache: 'no-store', signal })
      if (!response.ok) throw new Error(`the server answered ${response.status}`)
      return await response.json()
    } catch (error) {
      if (tries === 3) throw error
      await new Promise((done) => setTimeout(done, pause))
    }
  }
}
