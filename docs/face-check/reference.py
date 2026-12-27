"""Prepare local whole-person labels for the Svelo face coverage check."""
import argparse
import hashlib
import io
import json
from pathlib import Path
from urllib.request import urlopen
import zipfile

import numpy as np
from PIL import Image


def photo(folder, probe):
    folder.mkdir(exist_ok=True, parents=True)
    file = folder / f"{probe['id']:012}.jpg"
    if file.exists():
        data = file.read_bytes()
    else:
        with urlopen('https://s3.amazonaws.com/images.cocodataset.org/val2017/' + file.name,
                     timeout=30) as response:
            data = response.read()
    if hashlib.sha256(data).hexdigest() != probe['sha256']:
        raise ValueError('Original differs for ' + file.name)
    if not file.exists():
        file.write_bytes(data)


def build(source, target, photos):
    probes = json.loads(Path(__file__).with_name('probes.js').read_text().removeprefix('export default '))
    data = json.loads((source / 'panoptic_val2017.json').read_text())
    rows = {r['image_id']: r for r in data['annotations']}
    target.mkdir(exist_ok=True, parents=True)
    with zipfile.ZipFile(source / 'panoptic_val2017.zip') as archive:
        for probe in probes:
            if 'raw' in probe:
                continue
            item = rows[probe['id']]
            png = archive.read('panoptic_val2017/' + item['file_name'])
            mask = np.asarray(Image.open(io.BytesIO(png)).convert('RGB'), dtype=np.uint32)
            ids = mask[:, :, 0] + 256 * mask[:, :, 1] + 65536 * mask[:, :, 2]
            if ids.shape != (probe['height'], probe['width']):
                raise ValueError('Incorrect dimensions for ' + item['file_name'])
            x, y = probe['cheek']
            current = ids[y, x]
            out = np.zeros_like(ids, dtype=np.uint8)
            out[ids == 0] = 255
            for person in item['segments_info']:
                if person['category_id'] != 1:
                    continue
                selected = 1 if current == person['id'] else 2
                out[ids == person['id']] = 255 if person['iscrowd'] else selected
            if out[y, x] != 1:
                raise ValueError('Missing selected person for ' + item['file_name'])
            file = target / (Path(item['file_name']).stem + '.bin')
            pixels = out.tobytes()
            if hashlib.sha256(pixels).hexdigest() != probe['reference']:
                raise ValueError('Reference differs for ' + file.name)
            file.write_bytes(pixels)
            if photos:
                photo(photos, probe)
            print(file.name)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('annotations', type=Path)
    parser.add_argument('labels', type=Path)
    parser.add_argument('--photos', type=Path, help='Also fetch or verify the corresponding COCO JPEGs here.')
    args = parser.parse_args()
    build(args.annotations, args.labels, args.photos)
