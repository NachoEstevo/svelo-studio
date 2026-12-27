"""Summarize paired global and face-limited measurements from the local browser."""
import json
from pathlib import Path
from statistics import mean, median
import sys


def totals(probes, first, second):
    pixels = sum(p[first]['pixels'] for p in probes)
    assert pixels == sum(p[second]['pixels'] for p in probes)
    numbers = []
    for metric in ['changed', 'over2']:
        numbers.append(' → '.join(f'{sum(p[k][metric] for p in probes):,}' for k in [first, second]))
    return f"{pixels:>11,}   {numbers[0]:>23}   {numbers[1]:>23}"


def summary(name, rows):
    if not rows:
        return
    ok = [r for r in rows if 'coverage' in r]
    print(f'\n{name}    linked {len(ok)} of {len(rows)}')
    for r in rows:
        if 'coverage' not in r:
            print(r['name'], r.get('stage'), r.get('error'))
    active = [r['people']['global'] for r in rows if r.get('scope') == '-1' and 'people' in r]
    if active:
        print('Unlinked global changes on other people', sum(g['others']['changed'] for g in active))
        print('Unlinked global background changes', sum(g['background']['changed'] for g in active))
    if not ok:
        return
    print('Disabled exact', sum(r['disabledExact'] for r in ok), 'of', len(ok))
    print('Median link time', median(r['ms'] for r in ok), 'ms')
    print(f"{'Probe':<14} {'Mask':>8}  {'Pixels':>11}   {'Changed':>23}   {'Above 2':>23}")
    labels = dict.fromkeys(k for row in ok for k in row['coverage'])
    for label in labels:
        cases = [r for r in ok if label in r['coverage']]
        coverage = mean(r['coverage'][label] for r in cases)
        probes = [r['patches'][label] for r in cases]
        print(f'{label:<14} {coverage:>8.2%}  ', totals(probes, 'global', 'limited'), sep='')
        if 'limitedTexture' in probes[0]:
            print(f"{' + recovery':<24}", totals(probes, 'globalTexture', 'limitedTexture'), sep='')
    labeled = [r['people'] for r in ok if 'people' in r]
    if labeled:
        print(f'Whole-person labels in {len(labeled)} photos')
        for label in ['selected', 'others', 'background']:
            pairs = [{k: v[label] for k, v in row.items()} for row in labeled]
            print(f'{label:<24}', totals(pairs, 'global', 'limited'), sep='')


def report(path):
    rows = json.loads(path.read_text())
    print(path.name, len(rows), 'measurements')
    summary('RAW', [r for r in rows if 'set' not in r])
    for label in ['original', 'additional']:
        summary(label, [r for r in rows if r.get('set') == label])
    summary('JPEG', [r for r in rows if 'set' in r])


if __name__ == '__main__':
    if not sys.argv[1:]:
        sys.exit('Provide one or more JSON measurement files.')
    for argument in sys.argv[1:]:
        report(Path(argument))
