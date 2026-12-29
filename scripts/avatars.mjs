// Gets the GitHub pictures of the people in contributors.json, so the app can show them without the
// internet: pnpm avatars
import { app, nativeImage } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import contributors from '../contributors.json' with { type: 'json' }

const folder = path.resolve(import.meta.dirname, '../src/renderer/people')

/** @param {string} github @returns {Promise<Buffer>} */
async function pictureOf(github, tries = 3) {
  try {
    const response = await fetch(`https://github.com/${github}.png?size=96`)
    if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${github}`)
    const image = nativeImage.createFromBuffer(Buffer.from(await response.arrayBuffer()))
    if (image.isEmpty()) throw new Error(`the picture of ${github} cannot be read`)
    return image.resize({ width: 96, height: 96 }).toPNG()
  } catch (error) {
    if (tries === 1) throw error
    return pictureOf(github, tries - 1)
  }
}

async function run() {
  await app.whenReady()
  const pictures = await Promise.all(contributors.people.map(({ github }) => pictureOf(github)))
  fs.rmSync(folder, { recursive: true, force: true }) // people who left the list
  fs.mkdirSync(folder)
  contributors.people.forEach(({ github }, i) => {
    fs.writeFileSync(path.join(folder, `${github}.png`), pictures[i])
    console.log(github)
  })
}
run().then(
  () => app.exit(),
  (error) => {
    console.error(error)
    app.exit(1)
  },
)
