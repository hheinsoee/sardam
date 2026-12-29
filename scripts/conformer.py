"""Makes the .gguf file for conformer-cli from a model like https://huggingface.co/freococo/myanmar_asr

    uv run --with numpy --with safetensors --with gguf scripts/conformer.py FOLDER OUT.gguf

FOLDER holds its model.safetensors, config.json, cmvn.json and vocab.json. No code of the model is run.
The attention decoder is left out, because the engine uses only the CTC output."""

import json
import sys
from pathlib import Path

import gguf
import numpy as np
from safetensors.numpy import load_file

folder, out = Path(sys.argv[1]), sys.argv[2]


def read(name):
    return json.loads((folder / name).read_text(encoding='utf-8'))


config, cmvn, vocabulary = read('config.json'), read('cmvn.json'), read('vocab.json')
assert (config['sample_rate'], config['n_fft'], config['win_length'], config['hop_length']) == (16000, 400, 400, 160)
assert config['conv_norm'] == 'layernorm' and config['blank_id'] == 0 and config['unk_id'] == 1
tokens = [text for text, _ in sorted(vocabulary.items(), key=lambda item: item[1])]
assert sorted(vocabulary.values()) == list(range(config['vocab_size']))


def mel_filters(count, bins=201, rate=16000):
    """The triangles of torchaudio's MelSpectrogram with its default values."""
    top = 2595 * np.log10(1 + rate / 2 / 700)
    points = 700 * (10 ** (np.linspace(0, top, count + 2) / 2595) - 1)
    steps = np.diff(points)
    slopes = points[None, :] - np.linspace(0, rate // 2, bins)[:, None]
    down, up = -slopes[:, :-2] / steps[:-1], slopes[:, 2:] / steps[1:]
    return np.maximum(0, np.minimum(down, up)).T.astype(np.float32)


writer = gguf.GGUFWriter(out, 'conformer-ctc')
writer.add_name('myanmar_asr')
writer.add_author('freococo')
writer.add_license('apache-2.0')
writer.add_source_url('https://huggingface.co/freococo/myanmar_asr')
writer.add_languages(['my'])
writer.add_description('Converted from model.safetensors for SarDam: 16-bit numbers, without the attention decoder.')
writer.add_uint32('conformer-ctc.block_count', config['n_layers'])
writer.add_uint32('conformer-ctc.attention.head_count', config['n_heads'])
writer.add_uint32('conformer-ctc.embedding_length', config['d_model'])
writer.add_uint32('conformer-ctc.mel_count', config['n_mels'])
writer.add_uint32('conformer-ctc.conv_kernel', config['conv_kernel'])
writer.add_token_list(tokens)
writer.add_tensor('mel.filters', mel_filters(config['n_mels']))
writer.add_tensor('mel.mean', np.array(cmvn['mean'], np.float32))
writer.add_tensor('mel.std', np.array(cmvn['std'], np.float32) + 1e-9)

NAMES = {'frontend.conv.0.': 'frontend.conv1.', 'frontend.conv.2.': 'frontend.conv2.', 'ctc_fc.': 'ctc.'}
for name, value in load_file(folder / 'model.safetensors').items():
    if name.startswith('decoder.') or name.endswith('inv_freq'):
        continue
    for old, new in NAMES.items():
        name = name.replace(old, new)
    if '.pw' in name and value.ndim == 3:
        value = value[:, :, 0]  # a convolution over one moment is a matrix
    if name.endswith('.dw.weight'):
        value = value[:, :, None, :]  # channels, 1, 1, time
    if name.startswith('frontend.conv') and name.endswith('.bias'):
        value = value[:, None, None]
    is_matrix = value.ndim > 1 and name.endswith('.weight') and '.dw.' not in name
    writer.add_tensor(name, value.astype(np.float16 if is_matrix else np.float32))
writer.write_header_to_file()
writer.write_kv_data_to_file()
writer.write_tensors_to_file()
writer.close()
