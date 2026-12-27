# Camera RAW and 16-bit PNG

Luma develops supported camera files locally in a dedicated Web Worker. The [vendored decoder](../assets/raw/README.md) uses Wasmedia's single-threaded WebAssembly build of LibRaw 0.22.2. Its browser-facing assets load only when needed. A project or reopened library uses the original camera bytes.

## Development path

1. LibRaw reads the sensor orientation, available black and white levels and color matrix. It unpacks the mosaic, scales it and requests camera white balance with the decoder's fallback when unavailable. It requests AHD demosaicing where supported and highlight blending (mode 2). Automatic brightness is disabled. See the [LibRaw processing parameters](https://www.libraw.org/docs/API-datastruct-eng.html).
2. The decoder produces linear RGB using sRGB primaries and 16-bit unsigned samples. The worker applies the [sRGB transfer curve](https://www.w3.org/Graphics/Color/srgb), produces RGBA16 values, and prepares an 8-bit canvas for thumbnails and reduced previews. The transfer happens after black-level correction and demosaicing.
3. The [upload path](../lib/raw-upload.js) uses normalized 16-bit textures when supported, with a half-float fallback. Reduced tiles use a box filter with global alignment. The [PNG encoder](../lib/png16.js) writes big-endian 16-bit RGBA rows, filters across tile edges and streams the compressed image using the browser's CompressionStream. See [PNG 3](https://www.w3.org/TR/png-3/).
4. A 16-bit file can preserve much smaller changes than an 8-bit encoding. Precision still depends on the input, development and the GPU's floating-point formats. This workflow renders bounded sRGB. It does not retain negative or above-white sensor values, provide user-selectable RAW processing parameters, or deliver HDR.

Camera support depends on the exact camera model, mode and compression. Some DNG variants and compressed camera formats require optional native codecs. A camera picker extension is not proof of compatibility. Processing is limited to 512 MiB files and 120 million sensor sites. Individual browser canvas and memory limits can be lower.

## Verification

- `node --test tests/raw.test.js tests/png16.test.js` exercises an original uncompressed [RGGB DNG generator](../tests/raw-fixture.js) without an embedded preview. It checks orientation, calibrated black and white levels, a linear wedge with more than 1,000 distinct rendered values, red/green/blue patches, and independently decoded PNG samples.
- With Luma running, open [browser RAW tests](http://127.0.0.1:4173/tests/raw.html). The Worker, IndexedDB reopen, texture uploads, browser PNG decoding and invalid file checks passed in Chrome 159 and WebKit 26 on macOS.
- Both browser engines also developed [Canon EOS 5D Mark III sample 771](https://raw.pixls.us/getfile.php/771/nice/Canon%20-%20EOS%205D%20Mark%20III.CR2) from [raw.pixls.us](https://raw.pixls.us/) into 5796 × 3870 pixels, with ISO 200, 70 mm, f/2.8 and 1/125 s metadata. The repository lists that specific input as CC0. The 24.76 MiB CR2 is excluded from this project. Its SHA-256 is `ec069b178b9383d80c72f8cdc1b79bd54ca451e7c20793b109d8ad73bef6bdf6`.
