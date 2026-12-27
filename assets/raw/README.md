# Local LibRaw decoder

[Wasmedia wlibraw 0.3.0](https://www.npmjs.com/package/@wasmedia/wlibraw/v/0.3.0) packages LibRaw 0.22.2 for browsers. Svelo uses the synchronous file interface inside a dedicated module worker. Browser-native image decoders cannot reliably provide demosaiced 16-bit camera data. The worker loads these files only for camera RAW input. They remain replaceable as a directory, with no remote requests or bundler plugin.

## Provenance and reproduction

The JS bindings and Wasm binary are copies from the npm tarball. The package declares source revision [66ffe1eaf813f09514f209b0538236e229c8da6f](https://gitlab.com/wasmedia/wlibraw/-/tree/66ffe1eaf813f09514f209b0538236e229c8da6f). The [build instructions](https://gitlab.com/wasmedia/wlibraw/-/blob/66ffe1eaf813f09514f209b0538236e229c8da6f/docs/building.md) cover the native dependencies, Wasm compilation and TypeScript bindings. To replace this module, build the pinned project and copy the same dist files into this directory, then rerun the [RAW checks](../../docs/raw.md).

From a scratch directory, the original files can also be obtained with the following commands.

```sh
npm pack --ignore-scripts @wasmedia/wlibraw@0.3.0
tar -xf wasmedia-wlibraw-0.3.0.tgz
# Use dist/api.js, dispose.js, file.js, image.js, params.js, types.js,
# wlibraw.js and wlibraw.wasm, plus dist/licenses/ and the top-level LICENSE.
```

The registry integrity value for the tarball is `sha512-n3nJM3Q6eO5Os1GulDV4uMCpw7g4L9E1aSLex6Oz1d2tggSHaYwHkFX7wOiEHt0Yvj985qgQB31kV9Y7/w80hw==`.

## Notices

The [Wasm artifact](wlibraw.wasm) is distributed under [LGPL 2.1](licenses/libraw-LICENSE.LGPL.txt). The bindings carry the [upstream wrapper license](licenses/wlibraw-LICENSE.txt). Keep the [copyright and dependency notices](licenses/) with the decoder. This software is based in part on the work of the Independent JPEG Group.

The binary also contains LittleCMS, copyright (c) 2023 Marti Maria Saguer. Its full [permission notice](licenses/lcms2-LICENSE.txt) is included. The OPFS CLI is unused. All originals and decoded buffers remain local.

## Optional X-Trans module

Supported scene-linear Fujifilm RAF files can also use a [parallel LibRaw build](xtrans/README.md). Its source, patches, Wasm binary and rebuild instructions are in this repository. The stock decoder above remains available for fallback and comparison.
