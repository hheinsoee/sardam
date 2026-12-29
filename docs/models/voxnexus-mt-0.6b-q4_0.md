---
license: other
license_name: voxnexus-mt-community-1.0
license_link: LICENSE
pipeline_tag: translation
inference: false
language:
  [ar, bn, cs, de, en, es, fa, fr, gu, he, hi, id, it, ja, km, ko,
   mr, ms, my, nl, pl, pt, ru, ta, te, th, tl, tr, uk, ur, vi, zh]
base_model: google/t5gemma-2-1b-1b
base_model_relation: finetune
tags:
  - machine-translation
  - multilingual
  - encoder-decoder
  - gguf
  - q4-0
  - t5gemma2
  - quantization-aware-training
extra_gated_prompt: >-
  By requesting access you agree to the VoxNexus MT Community License 1.0 and the
  Gemma Terms of Use. Evaluation, research and non-commercial use are free and need
  no registration. If you select "Commercial" with annual revenue up to USD 1,000,000,
  this form counts as your commercial-use registration under Section 4 of the license,
  and we will email your registration ID. Organizations above USD 1,000,000 need an
  Enterprise License; our team will contact you.
extra_gated_description: >-
  We use this information to issue your registration, administer the Community
  License and contact organizations that need an Enterprise License. See our
  Privacy Policy: https://www.voxnexus.ai/privacy
extra_gated_fields:
  Name: text
  Email: text
  Organization (or Individual): text
  Country: country
  Intended use:
    type: select
    options:
    - label: Evaluation – internal testing or proof of concept, not in production
      value: evaluation
    - label: Personal, academic or non-commercial
      value: personal
    - label: Commercial – products, services or internal business use
      value: commercial
  Annual revenue including affiliates (commercial use only):
    type: select
    options:
    - label: Not applicable – evaluation, research or non-commercial use
      value: not_applicable
    - label: Up to USD 1,000,000
      value: le_1m
    - label: Above USD 1,000,000 (Enterprise License required)
      value: gt_1m
  I agree to the license terms: checkbox
extra_gated_button_content: Agree and access
---

<div align="center" class="text-center">
  <img class="mx-auto dark:hidden" src="https://huggingface.co/spaces/voxnexusai/voxnexus-mt-0.6b-demo/resolve/main/assets/model-card/voxnexus-logo-light.svg" alt="VoxNexus" width="144">
  <img class="mx-auto hidden dark:block" src="https://huggingface.co/spaces/voxnexusai/voxnexus-mt-0.6b-demo/resolve/main/assets/model-card/voxnexus-logo-dark.svg" alt="VoxNexus" width="144">
  <p align="center">
    <a href="https://github.com/VoxNexusAI"><img class="inline-block" src="https://huggingface.co/spaces/voxnexusai/voxnexus-mt-0.6b-demo/resolve/main/assets/model-card/badges/github-badge.svg" alt="GitHub: Code" width="101" height="20"></a>
    <a href="https://huggingface.co/voxnexusai"><img class="inline-block" src="https://huggingface.co/spaces/voxnexusai/voxnexus-mt-0.6b-demo/resolve/main/assets/model-card/badges/huggingface-badge.svg" alt="Hugging Face: Models" width="151" height="20"></a>
    <br>
    <a href="https://discord.gg/wv9V5uNaT3"><img class="inline-block" src="https://huggingface.co/spaces/voxnexusai/voxnexus-mt-0.6b-demo/resolve/main/assets/model-card/badges/discord-badge.svg" alt="Discord: Join" width="99" height="20"></a>
    <a href="https://x.com/VoxNexusAI"><img class="inline-block" src="https://huggingface.co/spaces/voxnexusai/voxnexus-mt-0.6b-demo/resolve/main/assets/model-card/badges/x-badge.svg" alt="X: @VoxNexusAI" width="121" height="20"></a>
    <a href="https://www.linkedin.com/company/voxnexus-ai/"><img class="inline-block" src="https://huggingface.co/spaces/voxnexusai/voxnexus-mt-0.6b-demo/resolve/main/assets/model-card/badges/linkedin-badge.svg" alt="LinkedIn: Updates" width="129" height="20"></a>
  </p>
  <p align="center">
    <a href="https://www.voxnexus.ai">Website</a> ·
    <a href="https://huggingface.co/spaces/voxnexusai/voxnexus-mt-0.6b-demo">Demo</a> ·
    <a href="https://github.com/VoxNexusAI/voxnexus-mt.cpp">C/C++&nbsp;Engine</a> ·
    <a href="https://github.com/VoxNexusAI/voxnexus-mt-android">Android&nbsp;App</a> ·
    <a href="https://arxiv.org/abs/2612.13263">Technical&nbsp;Report</a> ·
    <a href="https://voxnexus.ai/community-license/register">Commercial&nbsp;License</a>
  </p>
</div>

# VoxNexus-MT-0.6B Q4_0

**VoxNexus-MT-0.6B Q4_0** is the GGUF deployment variant of [VoxNexus-MT-0.6B](https://huggingface.co/voxnexusai/VoxNexus-MT-0.6B), a **631M-parameter** model for direct translation between **33 languages and script variants**. Derived from [T5Gemma 2 1B-1B](https://huggingface.co/google/t5gemma-2-1b-1b), it has 12 encoder layers, 6 decoder layers, and a shared vocabulary of 128,219 tokens.

With quantization-aware training (QAT), Q4_0 retains near-BF16 translation quality. The complete GGUF package, including the tokenizer, is **346.04 MiB**, **71% smaller** than the BF16 weights. On the 32-language subset shared with **Hy-MT3-1.8B BF16**, Q4_0 scores better on all four neural metrics for both FLORES and WMT24++.

We also developed **VoxNexus-MT-0.6B SPT1** (Sparse-Pair Ternary 1-bit), a novel, ultra-low-bit, mixed-precision model with **1.016-bit MLP weights**. It fits in **160 MiB** while delivering excellent translation quality and high on-device decoding throughput. To integrate SPT1 into your product on Android, iOS, Linux, or Windows, visit [VoxNexus.ai](https://www.voxnexus.ai) to request a license and SDK package.

![Translation quality versus storage on FLORES and WMT24++ for five model families. Stars mark VoxNexus SPT1 (1.016-bit MLP weights).](https://huggingface.co/spaces/voxnexusai/voxnexus-mt-0.6b-demo/resolve/main/assets/model-card/quality-storage.png)

*Quality and storage across 28 shared languages: 756 FLORES directions and 23 WMT24++ directions.*

## Translation benchmarks

The table compares VoxNexus-MT-0.6B BF16, Q4_0 and SPT1 with translation baselines on five shared language sets. It reports six metrics for WMT24++ and for three FLORES groups: all directions, English bidirectional and Simplified Chinese bidirectional.

![Translation benchmark table comparing BF16, Q4_0, SPT1 and baselines across five language sets.](https://huggingface.co/spaces/voxnexusai/voxnexus-mt-0.6b-demo/resolve/main/assets/model-card/quality-by-coverage.png)

To reproduce our translation benchmarks, use the [evaluation scripts and instructions](https://github.com/VoxNexusAI/voxnexus-mt.cpp/tree/master/evaluation) in `voxnexus-mt.cpp`.

## Inference performance

We tested 16 deployments on four Android phones using **one CPU thread** for both prefill and decoding. Q4_0 ran on [voxnexus-mt.cpp v0.1.3](https://github.com/VoxNexusAI/voxnexus-mt.cpp/releases/tag/v0.1.3) and SPT1 on the VoxNexus SDK.

**VoxNexus-MT-0.6B Q4_0** averaged **99.10 tokens/s**, 7.5× the decoding speed of Hy-MT3-1.8B Q4_0. With the full output vocabulary, **SPT1** averaged **118.50 tokens/s** and had the lowest mean peak proportional set size (PSS) at **284.8 MiB**.

![Single-thread results for 16 deployments on four Android phones. Full-vocabulary SPT1 averaged 1.196× the decoding throughput of VoxNexus-MT-0.6B Q4_0.](https://huggingface.co/spaces/voxnexusai/voxnexus-mt-0.6b-demo/resolve/main/assets/model-card/mobile-performance.png)

*The benchmark uses six English ↔ Chinese FLORES inputs. Each model's throughput is measured in its own tokens per second.*

On the entry-level TECNO POP 7 (**2 GB of RAM, 32-bit Android**), Q4_0 decoded at **10.97 tokens/s** on a single CPU thread. With a 50k output shortlist, SPT1 reached **10.19 tokens/s** and its peak PSS was **197.6 MiB**.

## Quick start

> **Note:** Upstream `llama.cpp`, Ollama, and LM Studio do not yet support the `t5gemma2` encoder-decoder architecture. Use [voxnexus-mt.cpp](https://github.com/VoxNexusAI/voxnexus-mt.cpp) instead of Hugging Face's auto-generated "Use this model" commands.

To try on-device translation on your phone, install the [Android demo app](https://github.com/VoxNexusAI/voxnexus-mt-android) from its [releases](https://github.com/VoxNexusAI/voxnexus-mt-android/releases) and import `VoxNexus-MT-0.6B-Q4_0.gguf` on first launch, as its [guide](https://github.com/VoxNexusAI/voxnexus-mt-android#model) describes.

Build [voxnexus-mt.cpp](https://github.com/VoxNexusAI/voxnexus-mt.cpp) with CMake and a C++ toolchain. With the Hugging Face `hf` CLI installed, download the GGUF and pass it directly to `voxnexus-mt-cli`.

```bash
git clone https://github.com/VoxNexusAI/voxnexus-mt.cpp.git
cd voxnexus-mt.cpp
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --target voxnexus-mt-cli -j

hf download voxnexusai/VoxNexus-MT-0.6B-GGUF VoxNexus-MT-0.6B-Q4_0.gguf \
  --local-dir ./model

./build/bin/voxnexus-mt-cli \
  --model ./model/VoxNexus-MT-0.6B-Q4_0.gguf \
  --source eng_Latn --target zho_Hans \
  --repetition-penalty 1.0 \
  --text 'The meeting will start at nine tomorrow morning.'
```

Pass the source and target FLORES codes with the raw source text. For CUDA, build with `-DGGML_CUDA=ON` and pass `--n-gpu-layers -1` at runtime.

For Transformers inference, see the [VoxNexus-MT-0.6B BF16 model card](https://huggingface.co/voxnexusai/VoxNexus-MT-0.6B).

Verify the downloaded weights with their SHA-256 checksum, which is also in [SHA256SUMS](https://huggingface.co/voxnexusai/VoxNexus-MT-0.6B-GGUF/blob/main/SHA256SUMS) (on macOS, use `shasum -a 256 -c`):

```bash
echo "8e5bb02399d158d5d4ddf0f9a705115b60d8c2af4f301de43d2bcea7e2b9cd97  model/VoxNexus-MT-0.6B-Q4_0.gguf" | sha256sum -c
```

## Supported languages

Use these FLORES language codes with the `--source` and `--target` flags.

| Language or script | Code |
|---|---|
| English | `eng_Latn` |
| Chinese (Simplified) | `zho_Hans` |
| Chinese (Traditional) | `zho_Hant` |
| Hindi | `hin_Deva` |
| Spanish | `spa_Latn` |
| Modern Standard Arabic | `arb_Arab` |
| French | `fra_Latn` |
| Bengali | `ben_Beng` |
| Portuguese | `por_Latn` |
| Indonesian | `ind_Latn` |
| Urdu | `urd_Arab` |
| Russian | `rus_Cyrl` |
| German | `deu_Latn` |
| Japanese | `jpn_Jpan` |
| Marathi | `mar_Deva` |
| Vietnamese | `vie_Latn` |
| Telugu | `tel_Telu` |
| Turkish | `tur_Latn` |
| Tagalog | `tgl_Latn` |
| Tamil | `tam_Taml` |
| Western Persian | `pes_Arab` |
| Korean | `kor_Hang` |
| Thai | `tha_Thai` |
| Italian | `ita_Latn` |
| Gujarati | `guj_Gujr` |
| Polish | `pol_Latn` |
| Burmese | `mya_Mymr` |
| Ukrainian | `ukr_Cyrl` |
| Standard Malay | `zsm_Latn` |
| Dutch | `nld_Latn` |
| Khmer | `khm_Khmr` |
| Czech | `ces_Latn` |
| Hebrew | `heb_Hebr` |

## License

This model is released under the **VoxNexus MT Community License 1.0** (see [LICENSE](https://huggingface.co/voxnexusai/VoxNexus-MT-0.6B-GGUF/blob/main/LICENSE) and [NOTICE](https://huggingface.co/voxnexusai/VoxNexus-MT-0.6B-GGUF/blob/main/NOTICE)).
It is derived from **T5Gemma 2** and is also subject to the Gemma Terms of Use: Gemma is provided under and subject to the Gemma Terms of Use found at [gemma.ai/resources/terms](https://gemma.ai/resources/terms) (see [GEMMA_TERMS](https://huggingface.co/voxnexusai/VoxNexus-MT-0.6B-GGUF/blob/main/GEMMA_TERMS)).

- **Free** for evaluation, research and non-commercial use, with no registration.
- **Free commercial use** for organizations whose annual revenue, including affiliates, is **up to USD 1,000,000**, after registration: complete the commercial fields in this repository's access form, or [register on our website](https://voxnexus.ai/community-license/register).
- **Larger organizations** need an Enterprise License: partner@voxnexus.ai. If you grow past the threshold, notify us within 30 days; you then have a 90-day grace period.
- **Supply chains**: each commercial party (for example a solution provider and a device brand) must qualify on its own or hold an Enterprise License.
- **Attribution**: products that use this model commercially must display "Powered by VoxNexus".
- **Derivative models** must keep this license (including the revenue threshold) and the Gemma Terms, and their names must contain, but not begin with, "VoxNexus" (for example `acme-legal-VoxNexus-MT`).
- **Use** must comply with the Gemma Prohibited Use Policy.

Inference software, including [voxnexus-mt.cpp](https://github.com/VoxNexusAI/voxnexus-mt.cpp), is separate software and is not covered by this license. It is distributed under its own license.

Questions: developer@voxnexus.ai · Enterprise licensing: partner@voxnexus.ai

## Citation

If you use VoxNexus-MT-0.6B in your work, please cite our technical report.

```bibtex
@misc{wang2026voxnexusmt06bcompactmultilingualtranslation,
  title={VoxNexus-MT-0.6B: Compact Multilingual Translation from Structural Compression to Ultra-Low Bits},
  author={Zihao Wang and Zebiao Zhou and Xuemin Zhao and Dong Yu},
  year={2026},
  eprint={2612.13263},
  archivePrefix={arXiv},
  primaryClass={cs.CL},
  url={https://arxiv.org/abs/2612.13263},
}
```
