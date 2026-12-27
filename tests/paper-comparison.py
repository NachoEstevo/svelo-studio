"""Compare local print proof profiles on synthetic sRGB patches. See docs/paper-comparison.md."""

import hashlib
from itertools import product
from math import ceil
from pathlib import Path
import sys

from PIL import Image, ImageCms as cms, __version__


# Pin the vendor revisions without bundling ICC files.
PROFILES = [
    ("BayPhoto_Photographic_Lustre.icc", "23b7ec62bfcd76a2d4c38e5051df822280cb1dc1e578affdd99073debf7e9628"),
    ("BayPhoto_Photographic_Glossy.icc", "ff17872e4c97137177372adb48a969ec74d8fb4970a9d4aea0ca7d64b32bd6e9"),
    ("BayPhoto_Photographic_DeepMatte.icc", "41c37a4abb4bba8a8c28fc1afaf7bf7272a5e02c02cc69e7f96328d36bc71d88"),
    ("BayPhoto_FineArt_HahnemuhlePhotoRag308.icc", "555612afff8ee81a72d5cb736335608eb6e46acb913b493cb2fb5d480e9800a2"),
    ("WhiteWall_ICC_Inkjet_Hahnemuehle_Photo_Rag.icc", "70c0e69eb0d87b267a5d8f0b8bcca57714240ecdbf80d67908a8c454e1f7577d"),
]
GRID = list(product([round(i * 255 / 16) for i in range(17)], repeat=3))
SAMPLES = [(128, 128, 128), (30, 90, 230), (220, 70, 40)]
RELATIVE = cms.Intent.RELATIVE_COLORIMETRIC


def measure(image, srgb, path, intent):
    proof = cms.buildProofTransform(
        srgb, srgb, cms.getOpenProfile(str(path)), "RGB", "RGB",
        renderingIntent=intent, proofRenderingIntent=RELATIVE,
        flags=cms.Flags.SOFTPROOFING | cms.Flags.BLACKPOINTCOMPENSATION,
    )
    rgb = cms.applyTransform(image, proof).get_flattened_data()
    changes = sorted(max(abs(a - b) for a, b in zip(src, dst)) for src, dst in zip(GRID, rgb))
    median, p95 = (changes[ceil(q * len(changes)) - 1] for q in (0.5, 0.95))
    print(path.name, intent.name, median, p95, *rgb[len(GRID):])


def main(directory):
    srgb = cms.createProfile("sRGB")
    image = Image.new("RGB", (len(GRID) + len(SAMPLES), 1))
    image.putdata(GRID + SAMPLES)
    print(f"Pillow {__version__}, LittleCMS {cms.core.littlecms_version}, {len(GRID)} patches")
    print("Profile, intent, median, p95, proof RGB for", *SAMPLES)
    for name, expected in PROFILES:
        path = directory / name
        if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != expected:
            raise SystemExit(f"Missing or changed profile {path}. Check docs/paper-comparison.md.")
        intent = cms.Intent.PERCEPTUAL if name.startswith("BayPhoto") else RELATIVE
        measure(image, srgb, path, intent)
        if name.startswith("BayPhoto_FineArt"):
            measure(image, srgb, path, RELATIVE)  # Isolate the effect of intent.


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python tests/paper-comparison.py PATH_TO_ICC_DIRECTORY")
    main(Path(sys.argv[1]))
