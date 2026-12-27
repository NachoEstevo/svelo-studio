# Optional X-Trans worker

This module accelerates the three-pass Fujifilm X-Trans development in [Svelo](../../../docs/fuji.md). The app fetches the compiled code for a supported RAF, once per development worker, then shares the compiled module with its children. Each worker has private memory. Replacing or deleting this decoder leaves the original [serial decoder](../README.md) available.

## Rebuild

The checked-in files use Emscripten 4.0.23, a POSIX shell, makefile source lists, `patch`, `shasum`, `tar` and `xargs`. With the Emscripten environment active, run from the repository root.

```sh
sh assets/raw/xtrans/build.sh
npm test
npm start
```

The build verifies and unpacks the included [LibRaw 0.22.2 source archive](libraw-0.22.2.tar.gz) in a temporary folder. It comes from the [upstream tag](https://codeload.github.com/LibRaw/LibRaw/tar.gz/refs/tags/0.22.2) with SHA-256 `627928088300ecde6ca91ffd202e189203f04ad61ad12f0fe9dc57b9a7a0fb3c`. To modify the decoder, edit the patches or the C++ interface, rebuild and replace `decoder.js` and `decoder.wasm` together. No new build tools are required to run the editor.

Choose **Verify X-Trans** on the [RAW performance page](http://127.0.0.1:4173/tests/raw-performance.html) and use a local RAF. Compare with the same LibRaw release before accepting any decoder change.

## Changes by Luma, 2026-12-26

- [Compressed RAF reading](fuji.patch) adds a little-endian Wasm fast path for bit fields fully within a four-byte window. The original code handles buffer ends, long prefixes and refills. Positive gradient ratios use a leading-zero count and one comparison to find the same capped shift.
- [X-Trans interpolation](xtrans.patch) splits the sensor-wide green limits from per-tile processing, preserves the two offset strides on narrow tiles, and replaces OpenMP dispatch with a [worker queue](../../../lib/xtrans.js). Each direction counts its 3 × 3 comparisons without a branch. Rolling integer sums reuse the overlapping part of each 5 × 5 neighborhood.
- [Worker interface](decoder.cpp) configures camera-linear development, saves the measured sites for refinement, initializes the worker’s CIELab tables and applies the final border interpolation. The full algorithm retains three passes and eight directions. SIMD is enabled. Fast math is disabled.

## License

This modified LibRaw build and its C++ interface are provided under the [GNU Lesser General Public License 2.1](../licenses/libraw-LICENSE.LGPL.txt), without warranty. Copyright © 2008–2025 LibRaw LLC. Includes code from dcraw, copyright © 1997–2018 Dave Coffin. See [copyright and bundled third-party notices](../licenses/libraw-COPYRIGHT.txt) and the notices in the source archive. Keep this source, the patches, build script and licenses together with the binary.
