# Decisions

One entry per choice that would be expensive to reverse. To change one, edit its
status and add the new decision below it. Do not delete old entries.

Entries are accepted unless they say otherwise.

## D1. Electron for the desktop app

**Choice:** Electron. React and TypeScript were part of this choice and were dropped in
[D13](#d13-plain-javascript-without-a-build-step).

**Why:** capturing the computer's own sound is the hardest part, and Electron offers
it on Windows and macOS through one built-in API. The whole project stays in one
language, which also makes it easier for contributors and coding agents.

**Cost:** a larger download and more memory than a native app. The models are already
about 900 MB, so the difference matters less here.

**Considered:** Tauri gives a smaller app, but we would have to write and maintain
separate Rust capture code for each system. Python is common for AI projects but hard to
package for people who are not developers.

**Asked again by the owner on 2026-12-29 (Rust instead?) and kept.** Speech recognition and
translation already run as C++ programs, so Rust would not make them faster. Measured in
the live demo: Electron used about 265 MB of memory and the two engines about 1.7 GB. The app
is 253 MB on disk and the models are 893 MB.

## D2. Whisper for speech recognition

**Choice:** whisper.cpp. `large-v3-turbo-q5_0` on Apple Silicon and `small-q5_1` on
Windows until task 0.2 gives real numbers.

**Why:** it handles English and Japanese in one model, runs on both systems, and is
MIT licensed. It took about 0.9 s per sentence on an M4.

**Cost:** it works on whole sentences, so text appears after a pause, not word by word.

## D3. VoxNexus-MT-0.6B for translation

**Choice:** VoxNexus-MT-0.6B Q4_0 through `voxnexus-mt.cpp`.

**Why:** the owner asked for the model used in Subtitle Vision. It is small (346 MB),
runs offline, and translates English and Japanese straight to Burmese.

**Risk:** nobody on this project has judged its Burmese on meeting language yet. Task
0.4 does that before the app is built around it. If it fails, `Translator` is an
interface, so another engine can replace it.

**What its terms ask of us** ([model card](models/voxnexus-mt-0.6b-q4_0.md), checked against the code
on 2026-12-29): run it with voxnexus-mt.cpp and FLORES codes, check the SHA-256, keep the weights
out of this repository, let people accept the licence on its page, show "Powered by VoxNexus", and
tell people about registration and the revenue limit. All of these are done.

## D4. Engines run as separate programs

**Choice:** start `whisper-server` and `voxnexus-mt-cli` as child processes instead of
linking them into the app.

**Why:** each carries its own version of the `ggml` library, which could clash inside one
process. It also keeps a crash contained: during testing, one bad language code took
`whisper-server` down.

## D5. Subtitles only, no spoken translation

**Choice:** v1 shows text and does not speak.

**Why:** a voice would cover the next thing the speaker says, and the app would capture
its own voice as computer sound.

## D6. One sound source at a time

**Choice:** computer sound or microphone. Not both together.

**Why:** with speakers on, the microphone hears the meeting as well, so each sentence
would appear twice. Mixing needs echo cancellation, which can wait.

## D7. The phone as a microphone

**Status: rejected** by the owner on 2026-12-29. The app uses the computer's own microphone
or sound.

## D8. Models are not part of the installer

**Choice:** every model can be installed by hand, from a file the user already has. For
Whisper, the app also offers a download button. For VoxNexus-MT, the setup screen opens the
model's page, where the user accepts the terms and downloads the file.

~~Version 1 accepts only the models listed in Architecture. Custom models can come later.~~
Replaced by [D15](#d15-any-translation-model-and-a-list-anyone-can-extend).

**Why:** it keeps the installer small and shows users the model's terms before use. Adding
files by hand also covers slow connections, offline computers, and copying models to
several computers from a USB drive.

**Cost:** the VoxNexus-MT step needs a Hugging Face account and is awkward.

**Open question before the first release:** the licence (section 5.1) allows
redistribution when its text, the Gemma terms and the NOTICE file go with the model and
businesses are told about the revenue limit. Hosting a copy ourselves would make setup a
single click. The owner should read the licence and choose.

## D9. MIT licence for this project's code

**Choice:** MIT.

**Why:** simple, widely understood, and the same as whisper.cpp, voxnexus-mt.cpp and
Subtitle Vision, so code can be shared in both directions. It covers only this
repository, not the models.

## D10. Translate whole sentences, not pieces

**Choice:** wait until a sentence is complete, then translate it once. Decided by the owner
on 2026-12-29 after the first live test.

**Why:** 7 of 10 pieces in that test ended mid-sentence, and their Burmese was weak or
incomplete. Burmese and Japanese both put the verb last, so half a sentence often has no
clear meaning.

**Cost:** Burmese for a long sentence appears only when the speaker finishes it. The dimmed
original text shows that the app is listening.

## D11. Cut long speech at natural points, but accuracy comes first

**Choice:** do not wait for a pause. Translate each part as soon as it is complete in
meaning, while the person is still speaking. Requested by the owner on 2026-12-29. This
refines D10, which still applies: half a sentence is never translated.

**Why:** in the second live test the speaker rarely paused, so Burmese covered 11 to 27
seconds of speech at a time. Shorter parts were also more accurate, because the translation
model leaves things out when the text is long.

**Cost:** speech is recognised several times, which uses more power. A part appears about 2
to 3 seconds after it was said, because two recognitions must agree first.

**Commas, added 2026-12-29:** a long part may also be cut at a comma: any
comma in English, only a comma after a clause in Japanese. Cutting after 「2つ目は、」
("the second one is") joined two separate problems into one wrong sentence. In 8 long test
sentences (4 English, 4 Japanese), the cut version was more accurate in 2 because the whole
sentence lost or changed a date. It was slightly weaker in 2, and the rest were equal.
Judged by the coding agent, not by the owner.

## D12. Name: SarDam

**Choice:** SarDam (စာတန်း), chosen by the owner on 2026-12-29. It is how the Burmese word for
"subtitle" sounds. The first name, Meeting Translator, was wrong because the app is also for
videos, lessons and deaf people. The app identifier is `com.heinsoe.sardam`.

## D13. Plain JavaScript without a build step

**Choice:** JavaScript modules with JSDoc types that `tsc` checks. No React, Tailwind, bundler or
runtime dependencies.

**Why:** the app has two small pages. Electron runs our source files as they are, so there is
nothing to configure, little to update, and the program people run is the code they can read.

**Cost:** updating the page is written by hand. If the main window grows much, think again.

## D14. Any language to any language, and captions

**Choice:** the user picks what is spoken and what to translate into. The languages are those that
both Whisper and VoxNexus-MT know: 32 to hear and 33 to read, because Chinese is written in two
ways. "No translation" shows captions and needs no translation model. Asked for by the owner on
2026-12-29.

**Cost:** only English and Japanese have detailed rules for where to cut the text, and only they
were tried with real speech. The others are cut at punctuation.

## D15. Any translation model, and a list anyone can extend

**Choice:** the app offers the models in `models.json`. A single button downloads the ones that suit
the computer. People can also add any translation or chat model as one GGUF file. Speech to text
stays with Whisper. Asked for by the owner on 2026-12-29.

**How:** `llama-server` from llama.cpp runs every model except VoxNexus-MT, which has an engine of
its own. Models on the list are recognised by SHA-256. For other files the GGUF header says whether
they can translate, and the app marks them as untested.

**Why a file in the repository:** adding a model needs no code, a test checks each entry, and a
person reviews it. The list is part of the app, so it works offline. "Get the newest list" fetches
`models.json` from `main`, only when somebody presses it (asked for by the owner on 2026-12-29).
Every entry is checked, and a model somebody already has never disappears from their list.

**Languages:** `recommend_lang` holds the languages a model was tried with and is good at. The app
shows them, and offers such a model first to somebody who chose that language.

**Not a live search of Hugging Face:** it has thousands of GGUF files, and nothing there says
whether one can write Burmese. "Find more models" opens the search page for people who want it.

**Hy-MT3 1.8B** is on the list because it can be downloaded without an account. On the 30 test
sentences its Burmese was usable, judged by the coding agent. It wrote "this morning" for 明日
("tomorrow") once. On the M4 Mac mini it needed 1.32 s per sentence (median) and 1.8 GB of memory,
against 0.09 s and 0.6 GB for VoxNexus-MT, which stays the first choice.

**Tried and not added:** Gemma 3 1B. It answered a request for Burmese in Telugu.

## D16. Donations

**Choice:** the support buttons open <https://www.heinsoe.com/support>. GitHub Sponsors cannot pay
out to Myanmar.

## D17. The app updates itself without Electron's updater

**Choice:** every 6 hours the app reads `releases.json` from `main`. For a new version it opens a
window once, with what changed since the version somebody has. That window does not take the keyboard
and no button in it is selected: in a test, what a person typed elsewhere went to the Update button.
Later the notice stays at the top of the main window and in the menu.

Nothing is installed until the user presses "Update". Then the app downloads what changed
([D23](#d23-an-update-downloads-only-what-changed)) or the whole `.dmg`, checks its SHA-256, puts the
new app in place of the old one and opens it again. If that fails it opens the `.dmg`, and the user
drags the app.

**Why not `electron-updater`:** on macOS it needs an app signed with an Apple certificate. Ours is
signed only ad hoc.

**Why `releases.json`, not the GitHub API:** the texts are in both languages, there is no request
limit, and the update appears only when the installer is really online.

**Cost:** whoever can push to `main` and publish a release can reach every user. Protect that GitHub
account with two-factor authentication. GitHub sees the address of each computer that asks, so the
check can be turned off in Settings.

Tried on 2026-12-29 with two packaged copies in Applications: 0.1.1 became 0.1.2 and opened again.

## D18. The texts of the app are JSON files that anybody can add to

**Choice:** `locales/<code>.json` holds the texts of one language. The app contains every file in the
folder, and "More languages…" lists the folder through the GitHub API and gets the newest file. Asked
for by the owner on 2026-12-29.

**How:** English fills the gaps, so an unfinished translation is useful, and a new text never waits
for translators. Unknown keys and wrong values are ignored, because the file may come from the
internet. Fetched files are kept for one version of the app: the next one already contains them.

**Codes:** BCP 47, checked by a test. `tl` stays valid beside its new form `fil`, because Whisper
knows only `tl`.

**The language decides the models:** a model that lists the chosen language in `recommend_lang` is
offered first and shown at the top. When none does, the page says so and asks for a suggestion.
During the first setup, choosing the app in Thai also sets the translation to Thai.

**Cost:** the GitHub API answers 60 requests an hour for each address. One press is one request.

## D19. Web addresses live in `settings.json` on GitHub

**Choice:** `settings.json` in the root of the repository holds the address behind every button that
opens a web page, such as "Support SarDam". A copy is part of the app. The app reads the newest one
from `main` together with the check for a new version, and with "Check now". Asked for by the
owner on 2026-12-29.

**How:** only names the app already knows and `https://` addresses count, anything else keeps the
address that came with the app. The fetched addresses stay in memory, so there is no second copy that
could become old. The landing page gets the same addresses when it is published.

**Not in it:** where the app downloads updates from. That address is part of the code.

**By hand:** `README.md` and `.github/FUNDING.yml` are shown by GitHub itself, so change the Support
address there too. It is not the file with the choices of a user, which is also called
`settings.json` but is in the user data folder.

## D20. Burmese speech has its own model and engine

**Choice:** [myanmar_asr](https://huggingface.co/freococo/myanmar_asr) by freococo (Apache 2.0), run
by our own `conformer-cli`. Asked for by the owner on 2026-12-29, because Whisper does not work for
Burmese.

**Tested on 2026-12-29** with 80 Burmese recordings of Google FLEURS up to 14 seconds long, on an
Apple M4: 10.1% of characters and 14.6% of syllables wrong, about 0.06 seconds for a recording. It
wrote nothing for silence and noise.

The same recordings with the app's Whisper settings: Whisper large v3 turbo and Whisper small got
100% of the syllables wrong. All 80 answers were unusable, often in other languages, after 4 and 7
seconds. English through the same test was right, so the test itself works.

**Why our own engine:** the model is not a Whisper model, and no engine we have can run it. ONNX
Runtime would add a large dependency ([D13](#d13-plain-javascript-without-a-build-step)). The program
is one file on top of the ggml library that whisper.cpp already brings, 1.5 MB when built. It wrote
exactly the same text as the original on all 80 recordings.

**The file:** `scripts/conformer.py` makes a `.gguf` of 39 MB from the original of 95 MB. It is on our
GitHub releases page under the tag `models`, with the licence. That release must never be marked
"latest", because the landing page downloads the app from the latest one.

**Limits:** it knows only Burmese, so English words in a Burmese sentence come out as Burmese
syllables. It writes numbers as words and no punctuation. A pause after an ending such as တယ် counts as
the end of a sentence.

**Not tested:** Windows, noisy rooms, several people at once, and regional accents.

**A Whisper model trained for Burmese was tested too and not added:**
[whisper-medium-myanmar](https://huggingface.co/chuuhtetnaing/whisper-medium-myanmar) (539 MB as
`q5_0`) on the same 80 recordings got 58% of characters wrong and needed about 12 seconds for a
recording, on a computer that was busy with other work. Part of that is a limit of whisper.cpp: it
writes at most 220 tokens for one piece of sound, about 73 Burmese letters, and longer sentences are
cut. Without the part after the cut 34% is still wrong.
[whisper-burmese](https://huggingface.co/t-chon/whisper-burmese) was not tested. It is a larger model
with the same limit, so it would be slower still.

**Whisper is off for Burmese** (`avoid_lang` in `models.json`), approved by the owner on 2026-12-29.
Somebody who chooses Burmese without this model sees one download button, not nonsense.

## D21. The main window is compact

**Choice:** 13 px text, 28 px buttons and 40 px bars, approved by the owner on 2026-12-29, who found
the first design too big. Still plain CSS ([D13](#d13-plain-javascript-without-a-build-step)): React
with shadcn, React Native and a native window were considered, and none of them was needed for this.

**Models:** a row shows the name, the size and the languages. A click shows the rest. The list shows
the recommended model and the ones on this computer, and "Show all models" the others, so it stays
short when the list grows.

**Start and its three menus** are in the title bar on every page, above the tabs, asked for by the
owner on 2026-12-29. **Settings** is a page of its own for what people choose once: the language of the
app, light or dark, and whether it looks for new versions. The subtitles stay light on dark, so they
can be read on any video. The app starts in English for everybody, also on a computer
in another language (the owner, 2026-12-29).

**What stays big:** the words in the transcript, and the height of Burmese lines. People who cannot
hear read them, and Burmese letters touch when lines are close.

**Gold** is for Start, the open tab, and the one button that a page or window is about.

## D22. Changes go to `dev`, and the owner merges

**Choice:** everybody makes a branch from `dev` and opens a pull request to `dev`. Only the owner
merges, into `dev` and from `dev` into `main`. Releases are made by hand. Asked for by the owner on
2026-12-29.

**Why:** installed apps read models, languages, web addresses and versions from `main`, so everything
on `main` reaches people at once. On `dev` it can be tried first. The steps are in
[AGENTS.md](../AGENTS.md) and [CONTRIBUTING.md](../CONTRIBUTING.md).

## D23. An update downloads only what changed

**Choice:** beside the installer, each release has one small file with the files that changed since
the version before, such as `SarDam-mac-arm64-from-0.1.3.tgz`. `releases.json` has its size and
SHA-256 under `patch`. The app copies itself, puts the changed files into the copy, checks the
signature, and then replaces itself as in D17. Somebody who missed versions gets one small file for
each of them. Asked for by the owner on 2026-12-29.

**Why:** the installer is 130 MB, and almost all of it is Electron and the engines. From 0.1.2 to 0.1.3
only 0.5 MB changed. Many of our users pay for each megabyte.

**Why this is safe:** the signature covers every file of the app, and each small file brings the
signature of its version. An app with even one other file does not pass, so the result is exactly the
released app or nothing. `scripts/release.mjs` also compares the two before a release.

**When it takes the whole installer:** a small file is missing or damaged, the app on this computer is
not exactly the released one, the app cannot replace itself, or the small files together are more than
half of the installer. A release that removes a file from the app, or brings a new Electron, has no
small file.

**Not chosen:** differences inside files (bsdiff). They would save a few hundred kilobytes and need a
tool in the app. **Windows** has no updates in the app yet. This part is only for macOS.

Versions up to 0.1.3 do not know small files, so their next update is a whole installer.
