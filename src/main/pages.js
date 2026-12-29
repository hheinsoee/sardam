import { net, protocol } from 'electron'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const ORIGIN = 'app://pages'
const source = path.resolve(import.meta.dirname, '..')
/** The only folders a page may read. */
const OPEN = ['renderer', 'core', 'shared']

/** Must run before the app is ready. */
export function registerPages() {
  protocol.registerSchemesAsPrivileged([
    { scheme: 'app', privileges: { standard: true, secure: true } },
  ])
}

/** Serves our own pages at app://pages/, so they get a real origin and strict rules. */
export function servePages() {
  protocol.handle('app', async (request) => {
    const { host, pathname } = new URL(request.url)
    const file = path.normalize(path.join(source, decodeURIComponent(pathname)))
    const [folder] = path.relative(source, file).split(path.sep)
    if (host !== 'pages' || !OPEN.includes(folder)) return new Response(null, { status: 404 })
    return net.fetch(pathToFileURL(file).href)
  })
}
