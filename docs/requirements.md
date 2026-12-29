# Requirements for v1

Status: **agreed** · 2026-12-29

## Who it is for

- Somebody who watches a video, follows a lesson or joins a call in a language they only partly
  understand, and wants the meaning quickly in their own language.
- Somebody who is deaf or hard of hearing and wants captions of what the computer plays or of what
  people nearby say.

Neither should have to send what they listen to to a cloud service.

## What v1 must do

| ID | Requirement | Accepted when |
|---|---|---|
| R1 | Listen to the computer's sound | Speech from a browser video and from a Zoom call both produce subtitles, with speakers and with headphones |
| R2 | Listen to a microphone, for people nearby | The user can pick any input device the computer lists |
| R3 | Understand many languages | The user picks one of the 32 languages in `languages.js` |
| R4 | Translate into the language the user picks | Every finished part gets a translation. If it fails, the original text still shows |
| R5 | Show floating subtitles | A window stays above other apps, including a full-screen call or video. The user can move it, resize it and change the text size. Clicks beside the text reach the app below |
| R6 | Show the original text too | Can be turned on or off. It helps when the translation looks wrong |
| R7 | Keep a transcript | The main window lists every line with its time. Save writes a `.txt` file. Closing without saving discards it, after a warning |
| R8 | Work without internet | After the models are installed, everything works offline |
| R9 | Guide the first setup | Somebody who knows nothing about models presses one button and gets models that suit their computer |
| R10 | Run on macOS 14.2 or newer (Apple Silicon) and Windows 10/11 (64-bit) | All other requirements pass on both |
| R11 | Install models by hand | Every model can be added from a file the user already has, with the computer offline |
| R12 | Start and stop from the menu bar | One click on the menu bar button (macOS) or the tray icon (Windows) shows the subtitles and starts, one more click stops and hides them |
| R13 | Show captions without a translation | "No translation" works, and needs no translation model |
| R14 | Use another translation model | Any translation or chat model in one GGUF file can be added and chosen |
| R15 | Let people add models to the list | One entry in `models.json`, without code. A button gets the newest list |
| R16 | Tell people about a new version | The app looks every 6 hours, shows what changed, and updates itself when the user presses the button. It downloads only what changed. The check can be turned off |
| R17 | Show who helped | About lists the people in `contributors.json` |
| R18 | Use the app in one's own language | A language is one JSON file in `locales/`. The app can get new ones from GitHub without an update |
| R19 | Change web addresses without a new version | `settings.json` on `main`: the app reads it when it looks for a new version, and the landing page when it is published |

### Speed

Measured from the moment a speaker pauses to the moment the translation appears.

| Computer | Target |
|---|---|
| Apple Silicon Mac | 2.5 seconds or less for a sentence of up to 6 seconds |
| Windows laptop | Not set. Task 0.2 measures it first |

If the computer cannot keep up, the app says it is running behind and suggests
the smaller speech model. It never drops sentences silently.

## Not in v1

- **Speaking the translation aloud.** It would talk over the speaker, and the
  app would hear itself. macOS also has no Burmese voice, so it needs another model. This is the
  most likely v2 feature.
- **Guessing the spoken language.** It makes every sentence slower. The user picks the language.
- **Computer sound and microphone at the same time.** With speakers on, the
  microphone hears the computer too and every line appears twice.
- **Who is speaking.** No speaker names or voice separation.
- **Joining calls as a bot, recording audio, or summaries.**
- **Phones**, either as an app or as a wireless microphone.
- **Intel Macs and Linux.**

## Answered by the owner on 2026-12-29

- Sound comes from the computer's own audio or its microphone. No phone.
- macOS comes first. A Windows computer is available for testing later.
- The app is not only for meetings and not only for Burmese.
- Accuracy matters more than speed, but nobody should wait long and then get many lines at once.

Whisper is weak at spoken Burmese, so Burmese has its own speech model since 2026-12-29
([D20](decisions.md)).
