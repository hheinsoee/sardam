# Architecture

Status: **agreed** · 2026-12-29

Items marked **[unproven]** have not been tested yet.

## The path from sound to subtitle

```mermaid
flowchart LR
  A1[Computer sound] --> W
  A2[Microphone] --> W
  W[Audio worklet<br/>16 kHz mono] --> S[Segmenter]
  S -->|speech so far, every 1.2 s| Q[Queue]
  S -->|finished speech| Q
  Q --> T[whisper-server<br/>or conformer-cli]
  T --> C[Cut into complete parts]
  C --> M{Translation wanted?}
  M -->|yes| E[voxnexus-mt-cli<br/>or llama-server]
  M -->|no| L
  E --> L[Lines]
  L --> O[Subtitle window]
  L --> H[Main window transcript]
```

Only one sound source is active at a time ([D6](decisions.md)).

## Processes

| Process | Runs | Why separate |
|---|---|---|
| Main | Queue, settings, models, engines, transcript, menu bar | The only place with file and network access |
| Subtitle window | Captures sound, finds speech, draws the latest lines | It is always open while listening. Must be transparent and on top |
| Main window | Transcript, settings, models, About | Can be closed while the subtitles keep running |
| `whisper-server` | Speech to text. Stays loaded | A crash does not take the app down |
| `conformer-cli` | Speech to text for one language, now Burmese. Stays loaded | Our own small program in `engines/conformer/`. Used instead of `whisper-server` |
| `voxnexus-mt-cli` | Translation with VoxNexus-MT. Stays loaded | No other program can run this model |
| `llama-server` | Translation with any other model. Stays loaded | Used instead of `voxnexus-mt-cli`, never together |

Pages come from `app://pages/`, which serves only `renderer/`, `core/` and `shared/`. A page can
load our own files and nothing else.

## Floating window

- The window is a large transparent sheet. Only the subtitle plate and the control bar are
  visible. Clicks anywhere else must reach the app below: call
  `setIgnoreMouseEvents(true, { forward: true })` and turn it off only while the pointer is
  over the plate or the bar.
- It is a macOS `panel`, shown with `showInactive()`, so it does not take the keyboard away
  from the app below. Whether it stays above a full-screen video or call is **[unproven]**.
- The control bar keeps its place and the plate grows away from it. In the lower half of
  the screen the plate grows up, in the upper half it grows down.
- While listening, the control bar shows only when the pointer is on the plate.
- The short view never shows half a sentence. Earlier lines appear in the tall view.
- The menu bar button starts and stops with one click. A right click opens the menu. Start
  it with `executeJavaScript(code, true)`, because sound capture needs a user action.

## Folder layout

```
models.json    The models the app offers. People add to it (see CONTRIBUTING.md)
releases.json  What changed in each version. Installed apps read it from the main branch
contributors.json  The people shown under About
settings.json  Web addresses, such as Support. Installed apps read it from the main branch
locales/       Every text the user sees, one file for each language
src/
  core/        Plain logic, no Electron: segmenter, cutting text, session, settings
  main/        Electron main process: windows, engines, models, downloads
  preload/     The typed bridge between main and windows
  renderer/    The two pages: HTML, CSS and JavaScript
  shared/      Types, languages
engines/       The source of our own engine, conformer-cli
scripts/       Engine builds, model tools, running the app with a sound file
resources/     Icons, and built engines (engines are not committed)
site/          Landing page, published by GitHub Pages
spikes/        Finished experiments
```

## Shared types

`src/shared/types.d.ts` is the contract between the parts: settings, models, lines, and what each
window may ask the main process to do.

`core/` depends on `Transcriber` and `Translator`, never on a real engine. Tests
pass in fakes.

## Capturing sound

### Computer sound

The subtitle window calls `getDisplayMedia()`. The main process answers through
`session.setDisplayMediaRequestHandler` with `audio: 'loopback'`. One API covers
Windows and macOS 14.2 or newer.

- `getDisplayMedia()` also requires a video track. We hand back the app's own
  window (`request.frame`) as the video and stop that track at once. This works with the
  screen recording permission denied, so the app never needs to ask for it.
- Ask for sound with `echoCancellation`, `noiseSuppression` and `autoGainControl` set to
  `false`. They are on by default and are meant for a person's voice in a call.
- `getDisplayMedia()` waits while the macOS permission prompt is open. Once allowed, it
  starts in about 0.1 s and does not ask again.
- Without a paid Apple certificate, macOS appears to treat every rebuild as a new app and
  asks again. This affects development and users who update an unsigned app.
- macOS needs `NSAudioCaptureUsageDescription` in `Info.plist`.
- **If the user denies permission, macOS reports no error.** The audio track simply
  arrives already ended. Always check `track.readyState` and show the permission
  help screen when it is `'ended'`. macOS does not ask a second time, so that screen must
  send the user to System Settings instead of offering a plain "try again".
- Sound protected against copying may arrive as silence. If no sound arrives for 15
  seconds, show a hint instead of an empty window.

### Microphone

`getUserMedia()` with the input device the user chose. macOS needs
`NSMicrophoneUsageDescription` in `Info.plist`.

## Finding sentences

The segmenter receives 20 ms frames and compares each frame's loudness with a running estimate of
the background noise, and with how loud the speaker has been. Music under a voice would otherwise
hide every pause, so sound much softer than the speaker counts as a pause too.

| Setting | Value | Reason |
|---|---|---|
| Speech starts after | 120 ms of voice | Ignores clicks and key presses |
| Sound kept from before the start | 200 ms | Keeps the first consonant |
| Segment ends after silence of | 700 ms, 440 ms once it is 3 s long, 280 ms once it is 6 s long | A short one waits for a real pause. A long one ends at the first small pause |
| Pause during music | Softer than 20% of the speaker | Measured with speech and music mixed |
| Shortest segment | 300 ms of voice | Ignores coughs |
| Longest segment | 14 s, cut at the quietest point of the last 2 s | Must fit Whisper's shortened window. The text around the cut is joined again |

## Speech to text

`whisper-server` from whisper.cpp, called over local HTTP with one WAV per segment.

Measured on an M4 Mac mini (16 GB) on 2026-12-29 with whisper.cpp 1.9.4,
`large-v3-turbo-q5_0`, greedy decoding and generated speech:

| Clip | Full 30 s window | `--audio-ctx 768` (about 15 s) |
|---|---|---|
| English, 5.9 s | 1.9 s | **0.9 to 1.0 s** |
| English, 5.9 s, Auto language | 2.9 s | 1.35 s |
| English, 0.9 s ("Can you check it?") | 1.9 s | 0.9 s |
| Japanese, 5.4 s | 2.0 s | 0.9 s |
| Quiet noise, 3 s | returned `.` | returned `.` |

What this means for the design:

- Always start the server with `-ac 768` (`--audio-ctx`). The text was the same in every
  clip at half the time.
- Cost barely depends on clip length, so many tiny segments are wasteful.
- Auto language adds about 0.4 s to every sentence, so the user picks the language.
- Noise returns text, not silence. Drop results that contain no letters.
- Memory is about 680 MB while loaded.

This was clean computer-generated speech. It was also tried with real English and Japanese videos.
Other languages, strong accents and bad microphones are **[unproven]**.

## Translation

One request runs at a time. On a crash or a timeout the engine restarts once, then the line is shown
without a translation and the next one continues. Engines and the first translation are loaded
before listening starts, so the first line is not late.

**`conformer-cli`** reads the number of samples and the samples from its input, and answers with the
text and a zero, so no port is opened. It writes a space where the speaker paused. A model for one
language lists it in `languages`, and `pickModel()` uses it only for that language. A model that writes
nonsense for a language lists that one in `avoid_lang` and is never used for it. If nothing is left,
the app asks for the download of a model that fits. When somebody
chooses that spoken language, the app changes to it by itself.

**VoxNexus-MT** runs in `voxnexus-mt-cli`. The app writes one line to its input and reads one
translation back. The languages are fixed when the process starts, so it restarts when they change.
Its authors list macOS and Windows as untested. It works on our M4 Mac mini. Windows is
**[unproven]**.

**Any other model** runs in `llama-server`, on `127.0.0.1` behind a secret path. How it is asked
depends on its `kind`:

| Kind | Asked with |
|---|---|
| `translategemma` | The text, and the two language codes in `chat_template_kwargs` |
| `chat` | One sentence that asks for the translation only. A model in `models.json` can bring its own `prompt` |

Thoughts and quotation marks around an answer are removed.

The languages and the translation model can change while listening. The new model loads beside the old
one, which continues until the new one is ready. Another speech model needs a restart of the capture.

VoxNexus-MT on the M4 Mac mini, 30 sentences, on the processor only: 0.09 s per sentence (median),
0.17 s for the slowest, and about 600 MB of memory.

### Where to cut the text

People pause in the middle of sentences and also talk for 20 seconds without pausing. The
app therefore cuts the **recognised text**, not only the sound. Each translated part must be
complete in meaning ([D10](decisions.md), [D11](decisions.md)). The rules are in
`src/core/live-text.js`. English and Japanese have detailed rules. All other languages are cut at
their own punctuation, and Thai, Khmer and Burmese also at spaces once a part is long.

| Cut | When | Example |
|---|---|---|
| Sentence end | Always | `。` `？` `.`, or a polite Japanese ending without 「。」, as in 「…と思います｜あとは…」 |
| Comma or complete clause | Only once the part has 25 Japanese or 60 English characters, and not when the sentence ends right after it | 「…確認して、」, 「…しましたが」, `…next Wednesday,` |
| Before a joining word or a new clause, English only | Only once the part has 90 characters | `…on Friday ｜ because the tests…` |
| Not a cut | A Japanese comma after a topic or a list item | 「2つ目は、」, 「怖い、」 |
| Silence | After 1.7 seconds without speech | Whatever is left is translated |
| Too long | More than 70 Japanese or 220 English characters with no other cut | At the last comma |

Endings that continue the sentence, such as 「ますが」, 「ですから」 or 「ましたら」, are not
sentence ends. A quoted question, as in 「何?ということ」, is not one either.

Three dots do not end a sentence: Whisper writes them when a voice trails off.

**While someone is still speaking**, the sound so far is recognised again every 1.2 seconds.
A part is translated only when two recognitions in a row agree on it, and the last words are
never trusted, because Whisper often changes them. The next recognition repeats text that
was already translated, so that text is removed by closest match, not exact match.

The text that is still open is shown dimmed in the original language.

Repeated recognition keeps the graphics chip busy while people talk. The cost on slower
computers is **[unproven]**.

## Models

`models.json` lists the models the app offers, best first. A test checks every entry. Files are kept
in a `models` folder inside the app's user data folder.

**One button.** `recommended()` picks the first model of each role that uses at most a quarter of the
computer's memory and can be downloaded without an account. Pressing Download gets what is missing.

**The newest list** comes from `main` when somebody presses the button. It is kept in
`model-list.json` in the user data folder until a new version of the app brings another list.

**Downloads** continue after a lost connection and after the app was closed. The unfinished file ends
in `.part`. It gets its real name only after its SHA-256 matches `models.json`.

**By hand**, also offline:

1. **Choose file** in the models screen. The app copies the file into the `models` folder.
2. **Open models folder**, put the file there, and return to the app. It checks the folder
   again whenever its window gets focus.

A listed model is recognised by its SHA-256, not its file name, so a renamed file still works.
Checking takes a moment, so the result is remembered until the file's size or date changes. For any
other GGUF file the app reads the header: whether the file is complete, and whether it is a model
that can translate. Such a model is marked as untested. Everything else is refused, with a message
that says whether it looks incomplete or is not supported.

## Testing

| Layer | How |
|---|---|
| `core/`, models, downloads | `pnpm check`: generated tones, fake engines, tiny model files and a local web server that drops connections |
| The real app | `scripts/try-app.mjs` plays a sound file into the app, prints the lines and saves pictures |
| Capture, windows, permissions | By hand on a real Mac or Windows computer, using the checklist in task 5.3 |

GitHub runs the first layer on macOS and Windows for every change.
