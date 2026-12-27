"""Select disjoint tuning and evaluation photographs from COCO panoptic val2017.

Reads the official validation JSON and ZIP. Write only into a scratch directory.
Runtime packages are for offline measurement, never needed in the studio.
"""
import io
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import sys
from urllib.request import urlopen
import zipfile

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt

root = Path(sys.argv[1])
data = json.loads((root/'panoptic_val2017.json').read_text())
photos = {i['id']: i for i in data['images']}
names = {c['id']: c['name'] for c in data['categories']}
items = sorted(data['annotations'], key=lambda a: a['image_id'])
used = set()
suite = []
(root/'data').mkdir(exist_ok=True)
(root/'reference').mkdir(exist_ok=True)


def select(group, count, classes, minimum, needs=(), exclude=(), maximum=1):
    found = 0
    for raw in items:
        i = raw['image_id']
        if i in used:
            continue
        photo = photos[i]
        total = photo['width']*photo['height']
        segments = raw['segments_info']
        labels = {s['category_id'] for s in segments}
        if labels.intersection(exclude) or (needs and not labels.intersection(needs)):
            continue
        candidates = sorted((s for s in segments if s['category_id'] in classes and not s['iscrowd'] and s['area']<=maximum*total),
                            key=lambda s: -s['area'])
        if classes and (not candidates or candidates[0]['area'] < minimum*total):
            continue
        used.add(i)
        split = 'tune' if found%2 == 0 else 'test'
        found += 1
        if reserve or group in ('mountain','architecture','road'):
            if found == count*2:
                return
            continue
        with archive.open('panoptic_val2017/'+raw['file_name']) as fh:
            mask = np.array(Image.open(io.BytesIO(fh.read())).convert('RGB'), dtype=np.uint32)
        ids = mask[:,:,0] + 256*mask[:,:,1] + 65536*mask[:,:,2]
        target = np.zeros_like(ids, dtype=np.uint8)
        target[ids == 0] = 255  # unlabeled, omitted from all counts
        info = dict(id=f'{i:012}', group=group, split=split)
        if candidates:
            best = candidates[0]
            info['category'] = names[best['category_id']]
            if group in ('people','animals','transport','objects'):
                # An ideal click maximally far from both background and frame.
                # This is a segmentation test and does not assess detection.
                if maximum<1:
                    a,b,w,h=best['bbox']
                    info['box']=[a/photo['width'],b/photo['height'],w/photo['width'],h/photo['height']]
                d = distance_transform_edt(np.pad(ids == best['id'],1))[1:-1,1:-1]
                y,x = np.unravel_index(d.argmax(),d.shape)
                info.update(x=(x+.5)/photo['width'],y=(y+.5)/photo['height'])
            if group == 'people':
                for person in candidates:
                    target[ids == person['id']] = 2
                for s in segments:
                    if s['category_id'] == 1 and s['iscrowd']:
                        target[ids == s['id']] = 255
            target[ids == best['id']] = 1
        if group in ('vegetation', 'waterRegion'):
            for s in candidates:
                target[ids == s['id']] = 1
        (root/'reference'/(info['id']+'.bin')).write_bytes(target.tobytes())
        suite.append(info)
        if found == count*2:
            return
    raise ValueError((group,found,count))


with zipfile.ZipFile(root/'panoptic_val2017.zip') as archive:
    details = '--details' in sys.argv
    scenery = details or '--landscape' in sys.argv
    reserve = scenery or '--horizons' in sys.argv
    select('water', 20, [187], .04, [155,178,148])
    select('trees', 25, [187], .04, [184])
    select('buildings', 25, [187], .04, [197,128,95])
    select('mountains', 15, [187], .04, [192,159,198])
    select('open', 15, [187], .04)
    select('indoor', 25, [], 0, [186,188,190,118,180,181], [187])
    select('other', 15, [], 0, exclude=[187])
    select('people', 40, [1], .08)
    select('animals', 20, range(16,26), .05)
    select('transport', 20, range(2,10), .05)
    select('objects', 20, range(27,91), .05)
    if scenery or '--horizons' in sys.argv:
        # Disjoint challenge set. Keep the general suite's IDs reserved.
        reserve = scenery
        select('snow', 30, [187], .05, [159])
        select('water', 45, [187], .05, [155,178,148])
        select('mountains', 25, [187], .05, [192,198])
        select('trees', 20, [187], .05, [184])
        select('buildings', 20, [187], .05, [197,128,95])
        select('open', 20, [187], .4)
        select('other', 20, [], 0, [159,155], [187])
    if scenery:
        # Reserve groups explored during calibration, including unsupported
        # classes, so the negatives and remaining assignments are stable.
        reserve = details
        select('mountain', 30, [192], .05)
        select('waterRegion', 50, [148,155,178], .08)
        select('vegetation', 50, [184,193,119,64], .08)
        select('architecture', 50, [128,197], .08)
        select('road', 40, [149], .08)
        select('absent', 30, [], 0, exclude=[192,148,155,178,184,193,119,64,128,197,149])

    if details:
        # Pick a smaller instance even when a larger one is nearby.
        used.update((86956,80932,246454))  # Disjoint from the face benchmark.
        reserve = False
        select('animals',50,range(16,26),.003,maximum=.05)
        select('transport',50,range(2,10),.003,maximum=.05)
        select('objects',50,range(27,91),.003,maximum=.05)
        select('people',50,[1],.003,maximum=.05)

(root/'suite.json').write_text(json.dumps(suite,indent=2))


def get(item):
    path = root/'data'/(item['id']+'.jpg')
    if path.exists() and path.stat().st_size:
        return
    for attempt in range(3):
        try:
            with urlopen('https://s3.amazonaws.com/images.cocodataset.org/val2017/'+path.name, timeout=45) as f:
                photo = f.read()
            Image.open(io.BytesIO(photo)).verify()
            path.write_bytes(photo)
            return
        except OSError:
            if attempt == 2:
                print('Failed', path)


with ThreadPoolExecutor(max_workers=5) as pool:
    list(pool.map(get,suite))
print(len(suite), 'rows')
