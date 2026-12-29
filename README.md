# SarDam (စာတန်း)

Live subtitles for anything your computer plays, translated into your language. *SarDam* is how
စာတန်း, the Burmese word for "subtitle", sounds.

Play a video, join a call or a lesson, or let people talk near the microphone. What they say
appears in a small window that stays on top, in the language you choose. It also shows captions
without a translation, for people who are deaf or hard of hearing.

Everything runs on your own computer. Sound is never saved and never sent anywhere. Every 6 hours
the app asks GitHub whether there is a new version and whether a web address has changed. You can turn
that off, and nothing is installed until you press Update.

> **Status: a test version.** It works on Macs with an Apple chip (M1 or newer) and macOS 14.2 or
> later. Windows is next.

## Install

1. [Download SarDam for Mac](https://github.com/hheinsoee/sardam/releases/latest/download/SarDam-mac-arm64.dmg),
   open the file and drag SarDam into Applications.
2. Open SarDam. macOS blocks it the first time, because it has no paid Apple certificate yet. Go to
   **System Settings → Privacy & Security** and press **Open Anyway**.
3. Press the download button in the app to get the models, about 2 GB.
4. Press **Start** and play something. macOS asks once for permission to record the computer's sound.

## What it does

- Understands 32 spoken languages and translates between them, in any direction
- Listens to the computer's own sound or to a microphone, with no extra audio driver
- Cuts long speech at natural points, so you do not wait for the speaker to pause
- Starts and stops with one click in the menu bar
- Saves the transcript as a text file, only when you ask it to
- Works without internet after the models are installed

Translations are made by a computer and can be wrong. You can show the original text under each
line to check.

## How it works

```
computer sound ─┐
                ├─► find speech ─► speech to text ─► cut into complete parts ─► translate ─► subtitles
microphone ─────┘                     (Whisper)                                (your choice)
```

## Models

The app needs one model that turns speech into text and one that translates. The setup screen
lists the models in [`models.json`](models.json) and downloads them for you. You can also add any
translation or chat model in GGUF format from a file.

Do you know a better model? [Add it to the list](CONTRIBUTING.md#add-a-model). It is one entry in
one JSON file.

## Build it yourself

You need a Mac with an Apple chip, the Xcode command line tools, Node 22.12 or newer,
[pnpm](https://pnpm.io), and either cmake or [uv](https://docs.astral.sh/uv/).

```bash
git clone https://github.com/hheinsoee/sardam.git
cd sardam
pnpm install
pnpm engines    # builds the four engines, a few minutes the first time
pnpm pack:dir   # makes dist/mac-arm64/SarDam.app
open dist/mac-arm64/SarDam.app
```

macOS asks once for permission to record the computer's sound.

## Documentation

| Read this | To learn |
|---|---|
| [Contributing](CONTRIBUTING.md) | How to add a model, a language or a fix |
| [Requirements](docs/requirements.md) | What v1 does, and what it leaves out |
| [Architecture](docs/architecture.md) | How the parts fit together |
| [Decisions](docs/decisions.md) | Why it is built this way |
| [v1 plan](docs/plans/2026-12-29-v1-plan.md) | What is done and what is next |
| [AGENTS.md](AGENTS.md) | Rules for AI coding agents, and useful for people too |

## Support the project

SarDam is free. If it helps you, you can [support it](https://www.heinsoe.com/support).

## Licences

The code in this repository is [MIT](LICENSE). Engines and models are separate works with their own
terms:

| Part | Licence |
|---|---|
| [whisper.cpp](https://github.com/ggml-org/whisper.cpp) and the Whisper models | MIT |
| [voxnexus-mt.cpp](https://github.com/VoxNexusAI/voxnexus-mt.cpp) and [llama.cpp](https://github.com/ggml-org/llama.cpp) | MIT |
| [myanmar_asr](https://huggingface.co/freococo/myanmar_asr) by freococo (Burmese speech) | Apache-2.0 |
| [VoxNexus-MT-0.6B](https://huggingface.co/voxnexusai/VoxNexus-MT-0.6B-GGUF) (translation) | VoxNexus MT Community License 1.0 and the Gemma Terms of Use |
| [Hy-MT3 1.8B](https://huggingface.co/tencent/Hy-MT3-1.8B-GGUF) (translation) | Apache-2.0 |
| [Electron](https://github.com/electron/electron) | MIT, and the licences of Chromium |
| [Lucide](https://lucide.dev) icons | ISC and MIT |
| Fonts | SIL Open Font License |

VoxNexus-MT is free for personal, research and other non-commercial use. Commercial users must
register with VoxNexus, and organisations with more than USD 1,000,000 in annual revenue need an
enterprise licence. Its use must also follow the Gemma Prohibited Use Policy. A copy of the
[model card](docs/models/voxnexus-mt-0.6b-q4_0.md) from 2026-12-29 is in this repository. Powered by
VoxNexus.

## Credits

The idea of pairing VoxNexus-MT with live Burmese output comes from
[Realtime Myanmar Subtitle Vision](https://github.com/kowinhtike/realtime-myanmar-subtitle-vision)
by Ko Win Htike (MIT), which reads subtitles from the screen. The same author's
[Myanmar Live Translator](https://github.com/kowinhtike/myanmar-live-translator) translates speech
on Apple Silicon Macs and has many more features.
