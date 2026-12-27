# Browser checks

The studio opened, edited, saved and exported a bundled photo in four desktop browser engines or distributions. Two phone layouts also completed the workflow. These checks ran locally on an Apple M4 Pro with 24 GiB of memory. They describe these browser builds and their reported capabilities. A physical panel, camera, touchscreen, battery and mobile memory limits all need separate checks.

![Face selection displayed beside the portrait in a 664 by 390 CSS pixel WebKit viewport](landscape.jpg)

The image above shows the [bundled portrait by Kateryna Hliznitsova](../../assets/photos/sources.md) in a WebKit phone layout. At 664 × 390 the portrait now occupies 183 × 244 CSS pixels, up from 47 × 63. The controls stay in a scrollable side panel.

## Results

The preview column reports the color space of the active WebGL drawing buffer. The texture limit is the largest side length the context reports. All passing contexts exposed WebGL 2, 16 fragment texture units and floating-point color buffers.

| Context | Texture limit | Preview | Output from Fitz Roy | Result |
| --- | ---: | --- | --- | --- |
| Chrome 159.0.8154.113 | 16384 | sRGB | sRGB PNG8, Display P3 PNG16 | Passed |
| Brave 159.1.101.67 | 16384 | sRGB | sRGB PNG8, Display P3 PNG16 | Passed |
| Playwright Firefox 162.0.1 | 8192 | sRGB | sRGB PNG8 and PNG16 | Passed |
| Playwright WebKit 26.0 | 16384 | Display P3 | sRGB PNG8, Display P3 PNG16 | Passed |
| Chrome 159, Pixel 5 emulation | 16384 | sRGB | sRGB PNG8, Display P3 PNG16 | Passed |
| WebKit 26, iPhone 13 emulation | 16384 | Display P3 | sRGB PNG8, Display P3 PNG16 | Passed |
| Safari 27, iPhone 17e Simulator, iOS 27.0 build 24A434 | 8192 | Display P3 | PNG8 and PNG16 with P3 selected for 16-bit | Passed through file creation |
| Safari 27.3.1 on macOS | — | — | — | WebDriver declined the session because remote automation was disabled. No settings changed. |

The [Playwright workflow](../../tests/browser-check.mjs) used fresh browser contexts. It set Exposure to +0.53, selected Sky on Fitz Roy, replaced the sky with Blue, flipped it, added a radial mask, painted a Patch, undid and redid it, then zoomed to 100%. It downloaded both PNGs at 700 × 467, checked their depth, dimensions and blue sky pixels, decoded the 16-bit file and verified its profile and low bits. After reloading, it checked the saved masks and repair, selected Water in Manatí, imported a portrait and filled all six slots with People, Face, Hair, Skin, Clothes and Subject. This tests interaction and rendering. It does not measure segmentation accuracy.

The Pixel 5 run used a browser touch stroke. The iPhone 13 layout used a touch tap plus a mouse stroke. Both checked the first touch pointer, switched orientation and exercised the controls at 568 × 320 and 932 × 430. A separate layout sweep checked 20 sizes in Chrome and WebKit with the mask picker, landscape options, Patch and portrait options. The sweep covered landscape heights from 320 to 430 and portrait widths from 320 to 390. All 160 views kept the panel and toolbar within their widths and the visible controls reachable.

The iOS Simulator run used a disposable device set, Safari itself and a local page harness. It verified reopening, Water, the six portrait selections and the WebGL error state. It supplied pointer events programmatically and inspected PNG dimensions and bit depth before the native save prompt. It did not exercise physical touch, the Files picker or saving to Photos. The simulator was shut down and deleted. The reusable [mobile test page](../../tests/browser-check-ios.html) below repeats that workflow and adds a decoded color check. The packaged page was verified separately in emulated WebKit and Chrome, including its refusal to run on an occupied origin.

## Regressions caught

- **16-bit Display P3 in Firefox.** Firefox ignored the requested ImageData color space. Import previously stopped while preparing the thumbnail. The studio now converts the thumbnail to sRGB when needed and keeps the original 16-bit P3 samples. The [raster tests](http://127.0.0.1:4173/tests/raster.html) reopened a P3 project, preserved unedited PNG and TIFF samples and checked edited outputs. This is independent of the sRGB JPEG workflow above.
- **Empty sky in WebKit.** On the same snapshot, two of 13 launches returned a transparent canvas immediately after the JPEG reported successful decoding. Both PNG files then had a black sky, despite a clean WebGL error state. Decoding into an owned bitmap and checking opacity before caching fixed this case. Twelve more launches produced 12 PNG8 and 12 PNG16 files byte-identical to the earlier successful reference. The [sky tests](http://127.0.0.1:4173/tests/sky.html) also force an empty first draw, a repeated failure and a valid opaque black sky.
- **Short landscape screens.** Below 680 px wide, the stacked layout could leave little room for a portrait. The side panel now fits down to 560 px wide when the window is at most 550 px tall. The mobile checks verify that navigation, zoom, the photo menu and export remain reachable.

## Run the checks

Start Svelo with `npm start`. The optional runner accepts one or more of `chrome`, `brave`, `webkit`, `firefox`, `android` and `iphone`. It uses an external Playwright installation and creates disposable profiles. It requires no package change in Svelo.

```sh
tools=$(mktemp -d)
export PLAYWRIGHT="$tools/node_modules/playwright-core"
export PLAYWRIGHT_BROWSERS_PATH="$tools/browsers"
npm install --prefix "$tools" --ignore-scripts --no-save playwright-core@1.66.1
node "$PLAYWRIGHT/cli.js" install firefox webkit
node tests/browser-check.mjs chrome brave firefox webkit android iphone
```

Chrome and Brave use the locally installed binaries. Set `BRAVE` to the executable path outside the default macOS location. Set `PORT` if the studio uses a different local port. The recorded WebKit run used Playwright Core 1.56.1 with its matching WebKit. The other final browser runs used 1.66.1. Firefox 142 from the older package stalled during startup on this Mac. The newer build ran with a disposable home and did not require any browser security changes.

For Safari, start Svelo on a fresh port with `PORT=43192 npm start`. Open [the mobile check](http://127.0.0.1:43192/tests/browser-check-ios.html) in a disposable simulator and press **Run check**. The page creates a local test library on that origin. A second run needs a new port or empty profile. Leave the page visible until the report opens. To check native touch and file handling, repeat the edits manually in the editor and complete the platform save prompt.

## Selection menu and export checks

The native selector for **Shift O** in WebKit could extend the panel's scrollable width by 9–15 CSS pixels even though only the color chip was visible. Its hit area now stays inside the visible control. A follow-up sweep with an active brush checked 11 sizes from 320 × 640 to 1440 × 900 in both WebKit and Chrome, including 568 × 320 landscape. There was no horizontal overflow after transitions settled. The six desktop and emulated phone workflows above also passed with a full set of masks.
