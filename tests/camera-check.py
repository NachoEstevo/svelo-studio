"""Measure held-out RAW chart patches with Svelo and optionally Core Image.

See docs/camera-check/README.md for input rights, units and interpretation.
Only the optional --fetch mode contacts the public source sites.
"""
import argparse
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path

import colour
import numpy as np


HERE = Path(__file__).resolve().parent
MANIFEST = json.loads((HERE.parent / "docs/camera-check/inputs.json").read_text())
GRAY = 21
D50 = colour.CCS_COLOURCHECKERS["ccb2014"].illuminant
WHITE = colour.xy_to_XYZ(D50)
P3 = colour.RGB_COLOURSPACES["Display P3"]
ADAPT = colour.adaptation.matrix_chromatic_adaptation_VonKries
TO_XYZ = ADAPT(colour.xy_to_XYZ(P3.whitepoint), WHITE, "Bradford") @ P3.matrix_RGB_to_XYZ
DE = colour.difference.delta_E_CIE2000


def verify(path, source):
    with path.open("rb") as data:
        if hashlib.file_digest(data, "sha256").hexdigest() != source["sha256"]:
            raise ValueError(f"Unexpected version of {path.name}")


def local(name, args):
    source = MANIFEST["files"].get(name)
    if source is None:
        source = next(p["RT"] for p in MANIFEST["profiles"].values() if p.get("RT", {}).get("file") == name)
    path = args.folder / name
    if args.fetch and not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
            part = Path(tmp.name)
        try:
            subprocess.run(["curl", "--fail", "--location", "--silent", "--show-error", "--retry", "2",
                            "--max-time", "120", "--output", part, source["url"]], check=True)
            verify(part, source)
            part.replace(path)
        finally:
            part.unlink(missing_ok=True)
    if not path.exists():
        raise FileNotFoundError(f"Missing {path}. Use --fetch to retrieve the public inputs.")
    verify(path, source)
    return str(path)


def spectra(card, args):
    """Read the measured target, or average pre-2014 reflectances for the Sony pair."""
    if card == "measured":
        text = Path(local("cc24-own.cie", args)).read_text()
        fields = text.split("BEGIN_DATA_FORMAT")[1].split("END_DATA_FORMAT")[0].split()
        rows = [line.split() for line in text.split("BEGIN_DATA\n")[1].split("END_DATA")[0].strip().splitlines()]
        if len(rows) != 24 or [r[0] for r in rows] != [f"{s}0{i}" for s in "ABCD" for i in range(1, 7)]:
            raise ValueError("Unexpected reference patch order.")
        indices = [i for i, name in enumerate(fields) if name.startswith("SPEC_")]
        # The nominal integer header labels round a uniformly sampled 106-band record.
        values = np.array([[float(row[i]) for i in indices] for row in rows]) / 100
        wavelengths = np.linspace(380, 730, len(indices))
        measured = np.array([r[-3:] for r in rows], dtype=float)
        d50 = colour.XYZ_to_Lab(spectral_target(wavelengths, values, "D50"), D50)
        if np.max(DE(d50, measured)) > .05:
            raise ValueError("Spectral integration disagrees with the measured D50 values.")
        return wavelengths, values
    data = list(colour.SDS_COLOURCHECKERS["BabelColor Average"].values())
    return data[0].wavelengths, np.array([sd.values for sd in data])


def spectral_target(wavelengths, values, light):
    """Reflectance × illuminant × 1931 2° observer, integrated at 1 nm."""
    grid = np.arange(380, 731)
    cmfs = colour.MSDS_CMFS["CIE 1931 2 Degree Standard Observer"][grid]
    weights = []
    for name in light.split("+"):
        spd = colour.SDS_ILLUMINANTS[name][grid]
        weight = cmfs * spd[:, None]
        weight[[0, -1]] *= .5
        weights.append(weight / weight[:, 1].sum())
    weight = np.mean(weights, axis=0)
    patches = np.array([np.interp(grid, wavelengths, row) for row in values]) @ weight
    return patches @ ADAPT(weight.sum(axis=0), WHITE, "Bradford").T


def target(shot, args):
    if shot["light"]:
        return spectral_target(*spectra(shot["card"], args), shot["light"])
    # The four unlabelled lights have only nominal D50 comparison values.
    key = "cca2014" if shot["card"] in {"1214", "0616"} else "ccb2014"
    return colour.xyY_to_XYZ(list(colour.CCS_COLOURCHECKERS[key].data.values()))


def centers(shot):
    corners = np.array(shot["centers"]).reshape((4, 2)) / shot["view"]
    return [(np.array([(1-x)*(1-y), x*(1-y), (1-x)*y, x*y]) @ corners).tolist()
            for y in np.linspace(0, 1, 4) for x in np.linspace(0, 1, 6)]


def prepare(shot, args):
    xyz = target(shot, args)
    job = dict(id=shot["id"], camera=shot["camera"], light=shot["light"], card=shot["card"],
               points=centers(shot), path=local(shot["file"], args),
               targetY=xyz[GRAY, 1], profiles={})
    if "flat" in shot:
        job["flat"] = local(shot["flat"], args)
    if shot["light"]:
        k, tint = {"A": (2856, 0), "D55": (5503, 16), "D65": (6504, 16)}[shot["light"]]
        job["fixed"] = dict(kelvin=k, wbTint=tint)
    for name, profile in MANIFEST["profiles"][shot["camera"]].items():
        if name == "RT":
            path = local(profile["file"], args)
        elif args.profiles:
            path = args.profiles / profile["file"]
            verify(path, profile)
        else:
            continue
        job["profiles"][name] = dict(path=str(path), sha256=profile["sha256"])
    return job, colour.XYZ_to_Lab(xyz, D50)


def read(command, run):
    return json.loads(subprocess.check_output(command, input=json.dumps(run).encode()))


def metrics(rgb, target_lab, selected, calibrated=None, independent=None):
    xyz = np.asarray(rgb) @ TO_XYZ.T
    lab = colour.XYZ_to_Lab(xyz, D50)
    patch = DE(lab, target_lab)
    if not np.isfinite(patch).all() or np.any(np.diff(xyz[18:, 1]) >= 0):
        raise ValueError("Check coordinates and neutral ramp order.")
    errors = patch[selected]
    neutral = selected & (np.arange(24) >= 18)
    drift = np.linalg.norm((lab-target_lab)[neutral, 1:], axis=1)
    rounded = lambda x: round(float(x), 4)
    result = dict(median=rounded(np.median(errors)), p95=rounded(np.percentile(errors, 95)),
                  maximum=rounded(errors.max()), worst=int(np.argmax(np.where(selected, patch, -1))) + 1,
                  neutral=rounded(drift.max()), above=int((np.max(rgb, axis=1)[selected] > 1).sum()),
                  errors=[rounded(x) for x in patch])
    if calibrated is not None:
        result["shift"] = rounded(np.median(DE(lab, calibrated)[selected]))
    if independent is not None:
        result["core"] = rounded(np.median(DE(lab, independent)[selected]))
    return result, lab


def compare(job, target_lab, scene, apple, radius):
    clipped = np.array(scene["clipped"]) / ((2*radius + 1)**2)
    selected = (clipped < .01) & (np.arange(24) != GRAY)
    out = dict(id=job["id"], camera=job["camera"], light=job["light"], card=job["card"],
               iso=scene["iso"], size=[scene["width"], scene["height"]],
               excluded=(np.flatnonzero(~selected) + 1).tolist(), clip=[round(float(x), 5) for x in clipped],
               profiles={})
    independent = None
    if apple:
        rgb = np.array(apple["samples"])
        gain = job["targetY"] / (rgb[GRAY] @ TO_XYZ[1])
        result, independent = metrics(rgb*gain, target_lab, selected)
        out["core"] = dict(size=[apple["width"], apple["height"]], decoder=apple["decoder"],
                           kelvin=round(apple["kelvin"]), tint=round(apple["tint"], 2),
                           ev=round(float(np.log2(gain)), 4), result=result)
    for name, profile in scene["profiles"].items():
        out["profiles"][name] = summarize(profile, target_lab, selected, independent)
    return out


def summarize(profile, target_lab, selected, independent=None):
    record = {k: round(v, 4) if isinstance(v, float) else v for k, v in profile.items() if k != "variants"}
    calibrated = None
    record["stages"] = {}
    for variant, rgb in profile["variants"].items():
        result, lab = metrics(rgb, target_lab, selected, calibrated, independent)
        record["stages"][variant] = result
        if variant in ("matrix", "map"):
            calibrated = lab
    return record


def save(report, path):
    # The local app server serves JS modules. Keep a single set of measurements
    # for the interactive report and command-line checks.
    encoded = json.dumps(report, allow_nan=False, separators=(",", ":"))
    if path.suffix == ".js":
        encoded = "// Generated by tests/camera-check.py\nexport default " + encoded
        encoded = encoded.replace('{"id":', '\n  {"id":').replace('{"kelvin":', '\n    {"kelvin":')
        encoded = encoded.replace('{"median":', '\n      {"median":')
    path.write_text(encoded + "\n")


def check(report, args):
    """Compare repeat measurements to the saved Svelo results. Core Image varies by OS."""
    module = HERE.parent / "docs/camera-check/measurements.js"
    reference = json.loads(module.read_text().split("export default ", 1)[1])
    if reference["radius"] != report["radius"]:
        raise ValueError("Use the reference patch radius for a regression check.")
    expected = {item["id"]: item for item in reference["captures"]}

    def verify_stages(label, live, saved):
        if live["stages"].keys() != saved["stages"].keys():
            raise ValueError(f"{label} changed stages.")
        for stage, result in live["stages"].items():
            # Small floating-point tolerance for different Python or Node builds.
            np.testing.assert_allclose(result["errors"], saved["stages"][stage]["errors"],
                                       rtol=0, atol=.001, err_msg=f"{label} {stage}")

    for item in report["captures"]:
        saved = expected[item["id"]]
        if item["excluded"] != saved["excluded"] or item["clip"] != saved["clip"] or item["size"] != saved["size"]:
            raise ValueError(f"{item['id']} changed clipping or dimensions.")
        profiles = set(saved["profiles"]) - (set() if args.profiles else {"Adobe", "Camera"})
        if profiles != item["profiles"].keys():
            raise ValueError(f"{item['id']} changed profiles.")
        for name in profiles:
            verify_stages(item["id"] + " " + name, item["profiles"][name], saved["profiles"][name])
    if "simulation" in report:
        verify_stages("simulation", report["simulation"], reference["simulation"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="Local scratch directory for input files")
    parser.add_argument("--out", type=Path, required=True, help="Aggregate report (.json or .js)")
    parser.add_argument("--profiles", type=Path, help="Optional local Camera Raw CameraProfiles folder")
    parser.add_argument("--fetch", action="store_true", help="Download missing public inputs and verify hashes")
    parser.add_argument("--cc0-only", action="store_true", help="Limit photographs to six CC0 originals")
    parser.add_argument("--apple", action="store_true", help="Include independent macOS Core Image development")
    parser.add_argument("--check", action="store_true", help="Compare Svelo patch errors to the saved measurements")
    parser.add_argument("--radius", type=int, default=20, choices=range(5, 33))
    args = parser.parse_args()
    cases = [prepare(shot, args) for shot in MANIFEST["shots"] if not args.cc0_only or "flat" not in shot]
    run = dict(jobs=[job for job, _ in cases], radius=args.radius, yWeights=TO_XYZ[1].tolist())
    if not args.cc0_only:
        mixture = spectral_target(*spectra("measured", args), "A+D55")
        run["mix"] = dict(targetY=mixture[GRAY, 1])
    samples = read(["node", HERE / "camera-check.mjs"], run)
    independent = {}
    if args.apple:
        with tempfile.TemporaryDirectory() as scratch:
            binary = Path(scratch) / "core"
            subprocess.run(["swiftc", "-O", HERE / "camera-check-core.swift", "-o", binary], check=True)
            independent = read([binary], run)
    data = [compare(job, lab, samples[job["id"]], independent.get(job["id"]), args.radius) for job, lab in cases]
    report = dict(radius=args.radius, colour=colour.__version__, numpy=np.__version__, captures=data)
    if "mix" in samples:
        report["simulation"] = summarize(samples["mix"], colour.XYZ_to_Lab(mixture, D50), np.arange(24) != GRAY)
    if args.check:
        check(report, args)
    save(report, args.out)
    for item in data:
        print(item["id"], "excluded", item["excluded"])
        for name, profile in item["profiles"].items():
            print(name, profile["kelvin"], {stage: s["median"] for stage, s in profile["stages"].items()})
        if "core" in item:
            print("Core Image", item["core"]["kelvin"], item["core"]["result"]["median"])


if __name__ == "__main__":
    main()
