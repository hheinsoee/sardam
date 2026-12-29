# Contributing

Thank you for helping. Small changes are very welcome, and you can write in Burmese or English.

The app shows everybody who helped under About. If you want to be there, add your name and your
GitHub name to [`contributors.json`](contributors.json) in your pull request. Your GitHub picture is
added with `pnpm avatars`, by you or by us before the next version. Translations, testing
and good bug reports count too.

Start with `pnpm install` and `pnpm check`. The rules that must not be broken, such as never saving
sound, are in [AGENTS.md](AGENTS.md).

## Send your change

1. Fork the repository on GitHub. Untick **Copy the `main` branch only**, because you need `dev`.
2. Make a new branch from `dev`:

   ```sh
   git clone https://github.com/YOUR-NAME/sardam.git
   cd sardam
   git switch dev
   git switch -c my-change
   ```

3. Make your change, run `pnpm check`, then commit and push your branch.
4. Open a pull request **to `dev`**, not to `main`. [@hheinsoee](https://github.com/hheinsoee) reads
   and merges it.

`main` is what people use: installed apps read the list of models, the languages and the web addresses
from it. Your change gets there when `dev` is merged into `main`.

## Most wanted: speech models for one language

Whisper knows about 100 languages, but many of them badly. For Burmese the app has a better model since
[myanmar_asr](https://huggingface.co/freococo/myanmar_asr). If you know or can train one for your
language, please add it:

- A **Whisper** model in the format of whisper.cpp (`.bin`). `models/convert-h5-to-ggml.py` in
  whisper.cpp converts one from Hugging Face.
- A model with the same design as **myanmar_asr**. `scripts/conformer.py` converts it, and `kind` is
  `conformer`.
- Anything else needs a new engine, so open an issue first.

Put your language in `recommend_lang`, and the app offers the model first to everybody who chooses it.

## Add a model

The list in the app is the file [`models.json`](models.json). You do not need to write code.

1. Find a **GGUF** file of a translation or chat model on Hugging Face, in one file and small enough
   for a laptop. For speech to text, use a Whisper `.bin` file made for whisper.cpp.
2. Add it. This fills in the size, the SHA-256 and the kind of model for you:

   ```bash
   pnpm model:add https://huggingface.co/OWNER/NAME/blob/main/FILE.gguf
   ```

3. Open `models.json`. Check `name` and `licence`, and write `about`: one or two plain sentences on
   why somebody would choose this model. English is required. Burmese (`my`) is optional.
4. Try it with a language you can read well. This downloads the model into `models/`, which Git
   ignores:

   ```bash
   pnpm engines                 # once
   pnpm model:try YOUR-ID en my
   ```

5. Run `pnpm check`. It explains what is wrong with an entry.
6. Open a pull request with the output of `pnpm model:try`, your computer, and your opinion of the
   translations.

We accept a model when its licence lets people use it, the translations are good in at least one
language that a reviewer can read, and a normal sentence takes less than about 2 seconds.

### Fields

| Field | Meaning |
|---|---|
| `id` | Unique name: small letters, numbers, dots and dashes |
| `role` | `speech` or `translation` |
| `kind` | How the model is asked: `whisper`, `conformer`, `voxnexus`, `translategemma`, or `chat` for all others |
| `size`, `sha256` | Of the file. The app refuses a file that does not match |
| `memory` | GB it needs while running. The app recommends a model that uses at most a quarter of the computer's memory |
| `url` | Where the app downloads it. Leave it out when people must accept something on the page first |
| `page` | The web page of the model |
| `prompt` | Optional, for `chat`: the exact request the model was trained on, with `{source}`, `{target}` and `{text}` |
| `languages` | Only for a speech model that knows a few languages: their codes. The app uses it for these and nothing else |
| `avoid_lang` | Only for a speech model: codes of spoken languages you tried and found useless. The app never uses the model for them |
| `recommend_lang` | Codes of the languages you tried and found good, such as `["my", "th"]`: what is spoken for `speech`, the target for `translation`. The app offers the model first to people who chose one of them |
| `about` | Why somebody would choose it, by language |

The order matters: the first model of each role is the best one. Put a new model last and say in the
pull request where you think it belongs.

## Add a spoken language

Whisper and the translation model must both know it. Add it to `src/shared/languages.js`, and its
Burmese name to `languages` in `locales/my.json`. If the language has its own full stop, or no spaces between
words, add its rules and a test to `src/core/live-text.js`.

## Translate the app

Every text is in [`locales/`](locales), one JSON file for each language. You do not need to write code.

1. Copy `locales/en.json`. The file name is the standard code of your language (BCP 47), such as
   `th.json`, `pt-BR.json` or `zh-Hant.json`.
2. Write the language in its own words in `name`, such as `ไทย`. Translate the texts, not the keys.
   You can leave some out: the app shows those in English.
3. `languages` holds names of languages. Fill it in only where the app shows them in English.
4. Run `pnpm check`, then `pnpm dev` to see your texts, and open a pull request.

People get your language as soon as it is on `main`: **More languages…** in the app reads this folder
from GitHub. The next version brings it along.

## Report a problem

Say which system you use, what you were listening to and what you expected. **Do not paste
transcripts of private calls.**
