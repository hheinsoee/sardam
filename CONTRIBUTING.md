# Contributing

Thank you for helping. Small changes are very welcome, and you can write in Burmese or English.

The app shows everybody who helped under About. If you want to be there, add your name and your
GitHub name to [`contributors.json`](contributors.json) in your pull request. Translations, testing
and good bug reports count too.

Start with `pnpm install` and `pnpm check`. The rules that must not be broken, such as never saving
sound, are in [AGENTS.md](AGENTS.md).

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
| `kind` | How the model is asked: `whisper`, `voxnexus`, `translategemma`, or `chat` for all others |
| `size`, `sha256` | Of the file. The app refuses a file that does not match |
| `memory` | GB it needs while running. The app recommends a model that uses at most a quarter of the computer's memory |
| `url` | Where the app downloads it. Leave it out when people must accept something on the page first |
| `page` | The web page of the model |
| `prompt` | Optional, for `chat`: the exact request the model was trained on, with `{source}`, `{target}` and `{text}` |
| `recommend_lang` | Codes of the languages you tried and found good, such as `["my", "th"]`: what is spoken for `speech`, the target for `translation`. The app offers the model first to people who chose one of them |
| `about` | Why somebody would choose it, by language |

The order matters: the first model of each role is the best one. Put a new model last and say in the
pull request where you think it belongs.

## Add a spoken language

Whisper and the translation model must both know it. Add it to `src/shared/languages.js`, and its
Burmese name to `src/shared/strings.js`. If the language has its own full stop, or no spaces between
words, add its rules and a test to `src/core/live-text.js`.

## Translate the app

All texts are in `src/shared/strings.js`. Copy the `en` block, translate it, and add it to `STRINGS`.

## Report a problem

Say which system you use, what you were listening to and what you expected. **Do not paste
transcripts of private calls.**
