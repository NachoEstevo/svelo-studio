# Soft proofing

Click the filename below the photo and choose **Soft proofing**. Load an RGB or CMYK printer ICC file for the exact lab, process and paper. Settings start at relative colorimetric with black point compensation. Select the intent recommended by the lab. The [lab guide](lab-workflows.md) covers Bay Photo, WhiteWall and Saal Digital.

## Match the input to the delivery

- A scene-linear RAW or Display P3 photo starts with **Display P3 · Edited photo**. The proof uses the edited P3 values, including colors outside sRGB. Choose this when the lab accepts your tagged P3 file.
- If the order requires an sRGB file, choose **sRGB · Lab delivery** and export sRGB. This applies the same gamut conversion used for delivery before simulating the paper. An sRGB edit already uses that input.
- The proof follows the selected photo. An explicit sRGB delivery choice stays in effect until changed. The badge shows which input is active. Click the profile name to change settings or **×** to leave the proof.

The canvas setting controls how the simulated result reaches the screen. A P3 proof can run on an sRGB screen, with the final preview mapped to sRGB. A profiled wide-gamut display can show more of the result. The exported photo, histogram, paired inspector samples and Before view stay independent of the proof.

## Compare and adjust

- Turn on **Gamut warning** to see the printer's estimated limits in pink. Toggle **Gamut** on the photo to check the underlying color. Clipping warnings are a separate overlay.
- Under **Check a monitor profile**, load an RGB monitor ICC to test the same input against the display profile independently. Cyan marks display limits, pink marks print limits and gold marks both. The browser manages the actual display. Svelo cannot detect whether a profile represents your current screen.
- **Simulate paper white** selects an absolute colorimetric return to the chosen input space. Leave it off when the lab calls for a relative white.
- **Create a print copy** duplicates the original and edit history into the local library. Adjust the copy for this paper. The original edit stays intact. Duplicating a large image requires additional browser storage.

Profiles stay in the tab. Svelo never embeds the printer or monitor ICC in a photo, preset or project. A screen preview cannot predict texture, gloss, ambient light or adjustments made at the lab.

## Record the test print

Reopen the active proof and choose **Print check sheet**. When changing profiles or rendering settings, apply **Preview proof** first. The sheet identifies the photo, edit revision, crop size and active proof settings. It includes the profile filenames and, where Web Crypto is available, SHA-256 fingerprints of their exact bytes.

Enter the lab, stock and finish, size, print date, viewing light and any lab color correction. Use the notes for observations and changes to try next. **Save sheet** downloads a printable, standalone HTML file. Save it next to your project. It contains the information above and any notes or measurements you enter. No image or ICC file is embedded. Drafts are temporary and specific to the edit and proof. Save before closing or reloading the tab.

For instrumented checks, open **CIELAB measurements**. Record the meter, measurement condition, reference white, observer and backing. Enter each target and reading as L*, a*, b* using matching conditions, or leave a whole triplet blank pending measurement. Svelo computes [CIEDE2000](https://hajim.rochester.edu/ece/sites/gsharma/ciede2000/) with unit weights for each complete pair. The sheet uses your readings only. It cannot connect to a meter, infer physical measurements from a screen or set a tolerance for your lab.

## Implementation and validation

A disposable web worker runs [Little CMS 2.19.1](https://github.com/mm2/Little-CMS/releases/tag/lcms2.19.1) locally without filesystem access. Each profile is limited to 32 MiB. The engine calculates a 65³ table using 16-bit RGB through the output profile and back to the same RGB space. The P3 transform shares the [ICC profile used for export](../lib/output-profile.js). The worker checks gamut alarms twice using different warning colors to distinguish a warning from actual magenta or green. Only the current proof setup is cached, with up to one table per input.

WebGL samples RGB using trilinear interpolation. It uses normalized 16-bit textures where supported and half floats otherwise. Warnings use the nearest knot to avoid blending flags. They are estimates near gamut boundaries. The [paper comparison](paper-comparison.md) reports direct transform and displayed RGB measurements separately.

The checked-in [WebAssembly module](../assets/proof/lcms.wasm) is built from the [pinned upstream commit](https://github.com/mm2/Little-CMS/tree/21c582a594fe5279f90c0b93437c398f93bf62b0) and [C interface](../assets/proof/proof.c) under the [MIT license](../assets/proof/LICENSE). The build uses [WASI SDK 35](https://github.com/WebAssembly/wasi-sdk/releases/tag/wasi-sdk-35).

```sh
LCMS_PATH=/path/to/Little-CMS WASI_SDK_PATH=/path/to/wasi-sdk sh assets/proof/build.sh
node --test tests/proof.test.js
node tests/proof-labs.mjs /path/to/profiles
```

Serve the app and open [/tests/proof.html](../tests/proof.html) to check P3 and sRGB presentation, a monitor warning and unproofed exports. The optional comparison accepts local printer ICC files. Lab profiles stay outside this repository.
