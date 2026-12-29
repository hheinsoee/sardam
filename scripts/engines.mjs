// Builds the four engines for this computer into resources/engines/<platform>-<arch>/. Usage: pnpm engines
// Needs git, a C++ compiler, and either cmake or uv (uv then fetches cmake).
// Tested on Apple Silicon. The Windows path is written but not tested yet (task 0.2).
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const target = `${process.platform}-${process.arch}`
const out = path.join(root, 'resources/engines', target)
const work = path.join(root, 'build/engines')
const isMac = process.platform === 'darwin'
const exe = process.platform === 'win32' ? '.exe' : ''

// Exact commits, so a moved tag cannot change what we ship.
const ENGINES = [
  {
    name: 'whisper-server',
    repo: 'https://github.com/ggml-org/whisper.cpp.git',
    tag: 'v1.9.4',
    commit: '927cfce34f31707e17f2bff35c349632fb9e2c3a',
    flags: [
      '-DWHISPER_BUILD_TESTS=OFF',
      '-DWHISPER_BUILD_EXAMPLES=ON',
      '-DWHISPER_BUILD_SERVER=ON',
      '-DWHISPER_SDL2=OFF',
      `-DGGML_METAL=${isMac ? 'ON' : 'OFF'}`,
      '-DGGML_METAL_EMBED_LIBRARY=ON',
    ],
  },
  {
    name: 'voxnexus-mt-cli',
    repo: 'https://github.com/VoxNexusAI/voxnexus-mt.cpp.git',
    tag: 'v0.1.3',
    commit: '356d5e133bf24fa831c792bbe7996dfb415f37af',
    flags: [
      '-DGGML_METAL=OFF',
      '-DLLAMA_BUILD_TESTS=OFF',
      '-DLLAMA_BUILD_EXAMPLES=OFF',
      '-DLLAMA_BUILD_SERVER=OFF',
      '-DLLAMA_OPENSSL=OFF',
    ],
  },
  {
    // Runs any other translation model. The VoxNexus source is a copy of llama.cpp, so one download is enough.
    name: 'llama-server',
    source: 'voxnexus-mt-cli',
    repo: 'https://github.com/VoxNexusAI/voxnexus-mt.cpp.git',
    tag: 'v0.1.3',
    commit: '356d5e133bf24fa831c792bbe7996dfb415f37af',
    flags: [
      `-DGGML_METAL=${isMac ? 'ON' : 'OFF'}`,
      '-DGGML_METAL_EMBED_LIBRARY=ON',
      '-DLLAMA_BUILD_TESTS=OFF',
      '-DLLAMA_BUILD_EXAMPLES=OFF',
      '-DLLAMA_BUILD_APP=OFF',
      '-DLLAMA_BUILD_SERVER=ON',
      '-DLLAMA_BUILD_UI=OFF',
      '-DLLAMA_USE_PREBUILT_UI=OFF',
      '-DLLAMA_OPENSSL=OFF',
    ],
  },
  {
    // Our own program for speech models that are not Whisper. It uses the ggml library inside whisper.cpp.
    name: 'conformer-cli',
    source: 'whisper-server',
    folder: 'engines/conformer',
    repo: 'https://github.com/ggml-org/whisper.cpp.git',
    tag: 'v1.9.4',
    commit: '927cfce34f31707e17f2bff35c349632fb9e2c3a',
    flags: ['-DGGML_METAL=OFF', `-DGGML=${path.join(work, 'whisper-server/ggml')}`],
  },
]
// GGML_NATIVE=OFF: otherwise the program uses this computer's CPU instructions and can crash on others.
const COMMON = [
  '-DCMAKE_BUILD_TYPE=Release',
  '-DBUILD_SHARED_LIBS=OFF',
  '-DGGML_NATIVE=OFF',
  '-DGGML_OPENMP=OFF',
]
if (isMac) COMMON.push('-DCMAKE_OSX_ARCHITECTURES=arm64', '-DCMAKE_OSX_DEPLOYMENT_TARGET=14.2')

/** @param {string} file @param {string[]} args */
const run = (file, args) => execFileSync(file, args, { stdio: ['ignore', 'ignore', 'inherit'] })
/** @param {string} file @param {string[]} args */
const read = (file, args) => execFileSync(file, args, { encoding: 'utf8' }).trim()

function findCmake() {
  try {
    read('cmake', ['--version'])
    return 'cmake'
  } catch {
    const venv = path.join(work, 'venv')
    const cmake = path.join(venv, exe ? 'Scripts/cmake.exe' : 'bin/cmake')
    if (!fs.existsSync(cmake)) {
      run('uv', ['venv', '-q', venv])
      run('uv', ['pip', 'install', '-q', '--python', venv, 'cmake'])
    }
    return cmake
  }
}

/** @param {typeof ENGINES[number]} engine @param {string} folder */
function clone(engine, folder) {
  for (let attempt = 1; ; attempt++) {
    fs.rmSync(folder, { recursive: true, force: true })
    try {
      run('git', [
        '-c',
        'http.version=HTTP/1.1',
        '-c',
        'advice.detachedHead=false',
        'clone',
        '-q',
        '--depth',
        '1',
        '--branch',
        engine.tag,
        engine.repo,
        folder,
      ])
      return
    } catch (error) {
      if (attempt === 5) throw error
      console.log(`  download failed, trying again (${attempt})`)
    }
  }
}

/** Our own source is part of the version, so a change is built again. @param {typeof ENGINES[number]} engine */
function versionOf({ commit, folder }) {
  if (!folder) return commit
  const hash = crypto.createHash('sha256')
  for (const file of ['CMakeLists.txt', 'main.cpp']) {
    hash.update(fs.readFileSync(path.join(root, folder, file), 'utf8').replaceAll('\r\n', '\n'))
  }
  return `${commit} ${hash.digest('hex')}`
}

fs.mkdirSync(out, { recursive: true })
for (const engine of ENGINES) {
  const version = versionOf(engine)
  const file = path.join(out, engine.name + exe)
  const stamp = path.join(out, `${engine.name}.version`)
  if (fs.existsSync(file) && fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8') === version) {
    console.log(`${engine.name} ${engine.tag}: already built`)
    continue
  }
  console.log(`${engine.name} ${engine.tag}: building`)
  const source = path.join(work, engine.source ?? engine.name)
  const isRight = () =>
    fs.existsSync(source) && read('git', ['-C', source, 'rev-parse', 'HEAD']) === engine.commit
  if (!isRight()) clone(engine, source)
  if (!isRight())
    throw new Error(
      `${engine.name}: the tag ${engine.tag} no longer points to the commit we expect`,
    )
  const cmake = findCmake()
  const build = path.join(source, engine.source ? `build-${engine.name}` : 'build')
  const project = engine.folder ? path.join(root, engine.folder) : source
  run(cmake, ['-S', project, '-B', build, ...COMMON, ...engine.flags])
  run(cmake, ['--build', build, '--config', 'Release', '--target', engine.name, '--parallel'])
  const built = ['bin', 'bin/Release']
    .map((d) => path.join(build, d, engine.name + exe))
    .find((f) => fs.existsSync(f))
  if (!built) throw new Error(`${engine.name}: the build finished but the program is missing`)
  fs.copyFileSync(built, file)
  fs.copyFileSync(path.join(source, 'LICENSE'), path.join(out, `${engine.name}.LICENSE.txt`))
  if (isMac) {
    run('strip', ['-x', file])
    run('codesign', ['-f', '-s', '-', file])
  }
  fs.writeFileSync(stamp, version)
  console.log(`${engine.name}: ${(fs.statSync(file).size / 1e6).toFixed(1)} MB`)
}
