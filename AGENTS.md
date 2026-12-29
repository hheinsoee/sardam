# Instructions for coding agents

SarDam (စာတန်း) is an open source desktop app for macOS, and later Windows. It turns
speech from the computer or a microphone into live subtitles in the language the user
chooses, with models that run on the user's own computer. It is for videos, lessons and
calls, and for deaf people. Do not write about it as a tool for meetings only.

## Before you write code

1. Read this file.
2. Open the [v1 plan](docs/plans/2026-12-29-v1-plan.md) and take the first
   unchecked task whose dependencies are done.
3. Read only the sections that task links to.

Work on **one task at a time**. A task is finished when its "Done when" list is
true and you have run its check, not when the code looks right. Then tick the
task in the plan and stop.

If something you find contradicts the docs, say so before building around it.
Changing a decision means editing [docs/decisions.md](docs/decisions.md) in the
same change as the code.

## Rules that must not be broken

**Privacy**
- Audio is never written to disk and never sent to an internet service.
- Transcripts stay in memory until the user presses Save.
- No analytics or crash reporting.
- The app may contact the internet only to download what the user asked for (a model, the newest
  `models.json`, a language of the app, an update), to open a web page the user clicked, and to read
  `releases.json` and `settings.json` every 6 hours. The user can turn that check off, and no
  update installs itself. No request says anything about the user.

**Security**
- Renderer windows keep `contextIsolation: true`, `sandbox: true` and
  `nodeIntegration: false`. They reach the main process only through the typed
  preload API.
- Engines listen on `127.0.0.1` only, on a random port, behind a random path
  (`--request-path`, `--api-prefix`). `whisper-server` replies with `Access-Control-Allow-Origin: *`,
  so without the secret path any website open in the browser could call it.
- A model the app downloads must match the SHA-256 in `models.json` before it gets its real
  name. A model the user adds from a file may be unknown: read its GGUF header, and never
  run code from it.
- Pages may load only our own files. Open web pages only from `settings.json`, `models.json` and
  `contributors.json`, never an address that a page sends.

**Engines**
- Send `whisper-server` only language codes from `src/shared/languages.js`. An
  unknown code crashes the whole server process.
- Do not use Whisper's `no_speech_prob` to detect silence. It returned 0.0 for
  pure noise in our test. The segmenter decides what is speech.
- Build release engines with `GGML_NATIVE=OFF`. The default uses the build
  machine's CPU instructions and can crash on other people's computers.

**Licences**
- Never commit model weights or engine binaries.
- Do not copy code from another project without keeping its licence notice.

**Both systems**
- macOS is built and tested first, Windows follows. Do not write code that only
  macOS can run without a Windows path beside it. Say which systems you tested.

## Conventions

- Plain JavaScript modules with JSDoc types, checked by `tsc` in strict mode. No build step,
  no React, no Tailwind, and no runtime dependencies ([D13](docs/decisions.md)). pnpm, Node
  22.12 or newer.
- Prettier: single quotes, no semicolons, trailing commas, 100 columns.
- Put logic in plain functions under `src/core/` with no Electron imports, so it
  can be tested without starting the app.
- Look up Electron, whisper.cpp and voxnexus-mt.cpp behaviour in their current docs.
  Do not rely on memory: the macOS audio API changed in Electron 39 and again in 45.
- All text the user sees lives in `locales/`, one JSON file for each language. A new text goes into
  `en.json` and `my.json`. Other languages show English until somebody translates it.
- Language codes are standard ones (BCP 47): `my`, `pt-BR`, `zh-Hant`.
- Commit messages: `feat(audio): cut long speech at the quietest point`. Do not
  add a `Co-Authored-By` line.
- Never put real recordings, transcripts, names or company details in tests,
  issues or docs. Use generated speech.

## Commands

| Command | Does |
|---|---|
| `pnpm dev` | Run the app |
| `pnpm check` | Types, formatting and tests. Run before finishing any task |
| `pnpm format` | Fix the formatting |
| `pnpm engines` | Build the four engines for this computer |
| `pnpm model:add <link>` | Add a model to `models.json` ([how](CONTRIBUTING.md#add-a-model)) |
| `pnpm model:try <id> [from] [to]` | Translate a few sentences with a listed model |
| `pnpm exec electron scripts/try-app.mjs …` | Run the real app with a sound file and save pictures. Usage is in the file |
| `pnpm pack:dir` | Build an unpacked app for testing, in `dist/` |
| `pnpm avatars` | Get the pictures of the people in `contributors.json` |
| `pnpm pack:installer` | Build the `.dmg` or the Windows installer, in `dist/` |
| `pnpm release` | Make the small update file, put sizes and SHA-256 into `releases.json`, print the release text |

On macOS, test computer sound with `pnpm pack:dir`, not `pnpm dev`. macOS gives
the audio permission to the program that started the app, so under `pnpm dev` it
goes to your terminal, which usually cannot ask for it.

## Branches

- `main` is what people use. Installed apps read `models.json`, `locales/`, `settings.json` and
  `releases.json` from it. `dev` is the next version.
- Make a new branch from `dev` for every change, and open a pull request to `dev`. Never commit to
  `dev` or `main` directly, except for step 5 below.
- Only the owner merges, by hand, and decides when a version is released. Nothing is merged or released
  automatically. `dev` goes into `main` with a merge commit, never squashed, or the two
  drift apart. New models and languages may go to `main` that way without a new version.

## Releasing a version

The app tells everybody about a version as soon as its entry in `releases.json` on `main` has
`files`. So the installer goes online first, and `releases.json` last.

1. In a pull request to `dev`: raise `version` in `package.json`. Write what changed at the top of
   `releases.json`, in English and Burmese, for people who do not program. Check that everybody who
   helped is in `contributors.json`, and run `pnpm avatars` for their pictures.
2. The owner merges it, and then `dev` into `main`. The next steps are on `main`.
3. `pnpm check`, `pnpm pack:installer`, then `node scripts/release.mjs > notes.md`. The script also
   makes the small file for people who have the version before, such as
   `dist/SarDam-mac-arm64-from-0.1.3.tgz`, and tries it ([D23](docs/decisions.md)).
4. Tag it `v1.2.3`, push the tag, and make the GitHub release with `dist/SarDam-mac-arm64.dmg`, the
   small file of step 3 and `notes.md`. Never rename them: the app and the landing page link to those
   names.
5. Commit and push `releases.json`, and merge `main` back into `dev`. GitHub keeps the old file for up
   to five minutes. After that, update an older copy of the app with its own button.

## Where things are

`spikes/` holds finished experiments. Read them for their results, but do not build on them.
`site/` is the landing page: plain HTML and CSS, published by GitHub Pages.
