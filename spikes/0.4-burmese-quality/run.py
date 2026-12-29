#!/usr/bin/env python3
"""Spike 0.4: translate the test sentences to Burmese and write a sheet for a native speaker to mark.

Usage: python3 run.py <voxnexus-mt-cli> <VoxNexus-MT-0.6B-Q4_0.gguf>
"""
import hashlib, subprocess, sys, time
from pathlib import Path

SHA256 = '8e5bb02399d158d5d4ddf0f9a705115b60d8c2af4f301de43d2bcea7e2b9cd97'  # from the model card
CODES = {'en': 'eng_Latn', 'ja': 'jpn_Jpan'}
here = Path(__file__).parent
binary, model = sys.argv[1], Path(sys.argv[2])

with model.open('rb') as f:
    got = hashlib.file_digest(f, 'sha256').hexdigest()
if got != SHA256:
    sys.exit(f'Wrong or incomplete model file.\n  expected {SHA256}\n  got      {got}')

rows = [line.split('\t') for line in (here / 'sentences.tsv').read_text('utf-8').splitlines() if line]
out, times = [], []
for lang, code in CODES.items():
    t0 = time.perf_counter()
    p = subprocess.Popen([binary, '-m', str(model), '-s', code, '-t', 'mya_Mymr', '--output-nul'],
                         stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    for i, text in enumerate(t for l, t in rows if l == lang):
        start = time.perf_counter()
        p.stdin.write((text + '\n').encode()); p.stdin.flush()
        buf = bytearray()
        while (c := p.stdout.read(1)) != b'\0':
            if not c: sys.exit(f'The engine stopped on: {text}')
            buf += c
        took = time.perf_counter() - start
        if i == 0: print(f'{lang}: first sentence, including loading the model: {time.perf_counter() - t0:.2f}s')
        else: times.append(took)
        out.append((lang, text, buf.decode().strip(), took))
    p.stdin.close(); p.wait()

times.sort()
summary = f'Median {times[len(times) // 2]:.2f} s, slowest {times[-1]:.2f} s per sentence (first of each language left out).'
sheet = ['# Burmese quality check', '', summary, '', 'Mark each line: **C** clear, **U** understandable, **W** wrong.', '',
         '| # | Original | Burmese | Mark |', '|---|---|---|---|']
sheet += [f'| {n} | {t} | {b} | |' for n, (_, t, b, _) in enumerate(out, 1)]
(here / 'result.md').write_text('\n'.join(sheet) + '\n', 'utf-8')
print(summary, f'\nSheet: {here / "result.md"}')
