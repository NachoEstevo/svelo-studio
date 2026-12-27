# Soft proofing

Click the filename below the photo and choose **Soft proofing**. Choose an RGB or CMYK printer ICC file for the exact lab, process and paper. Settings start at relative colorimetric with black point compensation. Select the intent recommended by the lab. The [lab guide](lab-workflows.md) covers Bay Photo, WhiteWall and Saal Digital.

- Turn on **Gamut warning** to mark colors outside the printer's estimated gamut in pink. The on-photo Gamut button toggles the warning instantly. Clipping warnings are a different overlay.
- Optionally open **Check a monitor profile** and load the current RGB monitor ICC file. The overlay compares edited sRGB to each profile independently. Cyan marks the monitor limit alone, pink the print limit alone and gold both. The browser still handles the actual display. Svelo cannot detect whether a chosen profile represents the current screen.
- **Simulate paper white** uses an absolute colorimetric return to sRGB. Leave it off when the lab calls for a relative white.
- **Create a print copy** duplicates the original and edit history into the local library. Adjust the copy for this paper. The original edit stays intact. Duplicating a large image requires additional browser storage.
- Click the profile name on the image to change settings. **×** switches the proof off. The last profile can be reused in the same tab. It is never embedded in an export, a preset or a project.

The proof simulates the sRGB delivery. On a P3 canvas the editor converts the simulated sRGB result to P3 for presentation. It cannot predict texture, gloss, the light in the room or colors outside that canvas. A high-quality print check still needs a profiled display and a test print under controlled light.

## Implementation and validation

A disposable web worker runs [Little CMS 2.19.1](https://github.com/mm2/Little-CMS/releases/tag/lcms2.19.1) locally. The engine reads a profile of up to 32 MiB with no filesystem access. It computes a 65³ table from 8-bit sRGB through the printer and back to sRGB. The WebGL preview interpolates the RGB channels. Warnings use the nearest table entry to avoid blending unrelated flags. They are estimates near gamut boundaries. The edit, histogram, paired inspector samples and image export use unproofed values.

The checked-in [WebAssembly module](../assets/proof/lcms.wasm) is built from the [pinned upstream commit](https://github.com/mm2/Little-CMS/tree/21c582a594fe5279f90c0b93437c398f93bf62b0) and [small C interface](../assets/proof/proof.c) under the [MIT license](../assets/proof/LICENSE). Linking the original color engine supports both RGB and CMYK printer tables, rendering intents and black point compensation without implementing a partial ICC interpreter. The build uses [WASI SDK 35](https://github.com/WebAssembly/wasi-sdk/releases/tag/wasi-sdk-35).

```sh
LCMS_PATH=/path/to/Little-CMS WASI_SDK_PATH=/path/to/wasi-sdk sh assets/proof/build.sh
node --test tests/proof.test.js
node tests/proof-labs.mjs /path/to/profiles
```

The optional lab test uses the five files from the [paper comparison](paper-comparison.md). The direct Wasm transforms matched all three independent RGB reference patches under six profile and intent combinations. Each combination also reproduced the 4,913 original grid nodes in the 65³ table. Off-grid interpolation can round differently from a direct transform. The lab and monitor profiles stay outside the repository.
