<div align="center">
  <h1><a href="docs/brand/README.md"><img src="docs/images/svelo.png" width="260" alt="Svelo"></a></h1>
  <p><strong>A RAW photo studio in your browser.</strong><br>
  Develop an album, retouch a portrait or build a layered composition. Your photos stay on your device.</p>
  <p><a href="https://svelo.nachoestevo.com/">Open Svelo ↗</a> · <a href="https://svelo.nachoestevo.com/guide/">Studio guide</a> · <a href="#compose-with-layers">Compose</a> · <a href="#film--street">Film &amp; street</a> · <a href="#development">Development</a> · <a href="docs/ROADMAP.md">Roadmap</a> · <a href="#license">License</a></p>
</div>

![The Patagonia folder open as a three-photo album in Svelo, with the Fitz Roy sunrise in Develop](docs/images/album.jpg)

**Develop** brings together [scene-linear RAW processing](#develop-a-raw), [Point Color and skin controls](#point-color-and-skin), [local masks](#masks) and [3D LUTs](#looks-and-luts). **Compose** adds layers, editable type and [object removal](#patch). Blood runs the color calculations in WebAssembly. WebGL 2 renders the preview and tiled exports.

## Start editing

[Open Svelo](https://svelo.nachoestevo.com/) on a device with WebGL 2. Choose **Open photos**, drop files on the welcome screen or select **Open folder**. You can start without an account. The first visit downloads no sample photos. Once you start editing, Svelo reopens the last active photo in the same browser profile.

- **Work offline.** In Studio settings, choose **Save offline** and wait for **Ready offline**. [Install Svelo](docs/offline.md) to open it in its own window. The editor and models use about 50 MB.
- **Open a folder as an album.** Review photos across subfolders and import your selection. Svelo checks for duplicates, opens the first photo and continues importing the rest. Click the album name beside the filmstrip or press **B** to switch between albums and **My photos**. [Rescan or export to a folder](docs/folders.md) on supported browsers.
- **Protect your library.** Check **Projects → Browser storage** to request persistent storage. Keep separate project backups. A local server and the public site have separate libraries. [Move an edit between them](docs/offline.md#protect-your-edits-when-changing-addresses).

### Try the controls

[Explore five editable examples](https://svelo.nachoestevo.com/docs/examples/). Move the divider to compare the original and the result. Choose **Edit in Svelo → Open copy** to inspect the steps or try a different edit.

1. Choose **Try sample photos** to open **Fitz Roy** with its reversible *Andean light* edit. Importing your own photos hides samples from the filmstrip. Choose **Show samples** in the filename menu to bring them back.
2. Choose **Edit**. Click **Auto** for a starting exposure, then drag sliders or type exact values. Double-click a label to reset its control. Hold the backslash key to see the original with the current framing.
3. Press **I** and click a point. The inspector compares RGB, Lab and ΔE₀₀ before and after editing. Shift-click to move the sample. Use the eyedropper beside **Color** to neutralize a gray area.
4. Choose **Crop** to reframe, rotate, flip or straighten. Use [Optics & repair](docs/optics.md) to fix distortion, guide verticals, align color fringes and repair spots. Choose **Retouch** beside **Auto** or press **Q**. Try **Find wires** first. Tap a number on the photo to keep that line and check **Preview** before applying. For a missed cable, choose **Wire preset** and drag from one end to the other. Try **Heal** or **Clone** with an Alt-clicked source for precise details.
5. Press **B** to search, filter by stars, sync a look or [export a selection](docs/project.md#export-a-shoot). Choose a naming pattern, check output sizes and [download a ZIP](docs/batch-zip.md). Large shoots stream to temporary browser storage when available. To move the edits, select at least two photos and click [Save shoot](docs/shoot.md). Keep the originals and any external DCPs with the file. Each photo keeps its crop, masks, repairs, history and rating.
6. Press **⌘ S** to open [Projects](docs/project.md). Save one photo with its original, history and LUTs, save a sidecar for the exact original, or set a local recovery point. Reopening creates a separate copy.

## Compose with layers

[Put a title behind Fitz Roy](https://svelo.nachoestevo.com/?example=compose) · [Fill letters with a photo](https://svelo.nachoestevo.com/?example=type) · [Change a portrait background](https://svelo.nachoestevo.com/?example=cutout) · [Layer guide](https://svelo.nachoestevo.com/guide/compose/) · [Keyboard shortcuts and tests](docs/compose.md)

![Svelo Compose with the title Patagonia between the sky and the summit of Fitz Roy. The layer panel shows the foreground mask, editable type and original photo.](docs/images/compose.jpg)

Press **Shift C** to move between the RAW editor and Compose. The first visit renders your current Develop edit, including its crop, local masks and repairs. Change the type, lift a person into a separate layer, paint on transparency or drag a gradient across a second photo. Use one of 16 blend modes and place an adjustment above the layers you want it to affect.

**Save both parts of a RAW project.** The [Develop project](docs/project.md) keeps the original and its edit history. The [composition file](docs/compose-document.md) keeps the layers, placed images and masks. [Standard export](docs/compose-render.md) offers transparent PNG and JPEG. [PNG 16-bit](docs/compose-deep.md) blends supported stacks in linear light and delivers sRGB or Display P3 with alpha. Compose follows the Develop preview in sRGB or Display P3 at 8 bits per channel. On large RAW photos you can start arranging layers while the full-resolution P3 master renders in the background.

**Move a layout into another editor.** [Export a layered PSD](docs/compose-psd.md) from the Compose Project menu. The file carries tagged sRGB pixel layers and a merged preview. Groups, clipping pairs and text are rasterized. Keep the composition to edit them in Svelo.

**Right-click a layer** or use **…** for the [layer menu](docs/compose.md#erase-or-edit-a-title). Press **E** to erase with a mask on editable type or photos. Use **Smart Text** for linked copies with independent masks and placement. The [typeface menu](docs/compose.md#erase-or-edit-a-title) offers eight variable fonts alongside DM Sans and system fonts.

Press **Cmd/Ctrl K** to find a tool. In Compose, **Cmd/Ctrl G** groups a range of layers. Move, rotate or scale the group, mask it with a rectangle or ellipse, mask a local adjustment and refine smart selections with **High detail**. Use [Retouch → Remove](docs/compose.md#remove-an-object) to mark a distraction over the full photo and compare three fills on your device. For thin lines or spots, open [Retouch](docs/compose.md#retouch-a-photo) directly from the Compose toolbar.

## Film & street

![Six Film and street looks with the original at left, compared across a portrait, city lights, a forest, the ocean and mountains](docs/images/film-street.jpg)

Press **P** in Develop to preview six looks on your photo. Try **Rice Paper** on a portrait, **Marigold** in afternoon light, **Sea Glass** on the coast, **Brick Lane** on a city street, **Last Train** under neon or **Newsprint** for monochrome. Set **Look intensity** from 0 to 100. Turn on **Film print curves** for individually editable red, green and blue responses in the shadows, midtones and highlights. Each recipe replaces curves, mixer, grading and the applied LUT while preserving exposure, white balance, masks and crop. Undo restores the previous grade.

[Download the six sRGB LUTs](https://svelo.nachoestevo.com/assets/looks/Film-and-Street.zip) for use with developed photos in other editors. The ZIP includes six full-strength 33³ cubes and the [usage terms](#license). Intermediate strengths can differ because Svelo interpolates the editable settings.

## Develop a RAW

![Svelo with dual-illuminant weights, HueSatMap, channel reconstruction and a 4900 K P3 edit from a Nikon D750](docs/images/scene-linear.jpg)

1. Drop in a supported camera file. **Auto** meters the scene and sets exposure. On a Fujifilm X-Trans RAF you can start editing while **Refining…** is visible. On an M4 Pro in Chrome, a 26 MP X-T4 RAF was editable in 1.59 seconds and fully developed in 3.07 seconds. Direct full-quality development fell from 13.35 to 2.30 seconds. Export waits for the full-quality result.
2. Expand **RAW**. Choose **Camera default**, a compatible profile embedded in a DNG or **DCP** to load a dual-illuminant profile for this camera model. The scale shows the contribution from each light. If the profile contains a supported [HueSatMap](docs/huesat.md), toggle it to compare its color correction with the matrices alone. Open [Profile rendering](docs/profile-look.md) to enable **Exposure offset**, **Color look** and **Tone curve** individually. Reimport older DCPs once to load their tables.
3. Under **Color**, choose **As shot**, select a lighting preset, set **Temperature** from 2,000 to 25,000 K or use the eyedropper on neutral gray. Fine-tune **Tint**. Available controls depend on the camera metadata.
4. Turn on **Highlight guide**. Amber indicates values above reference white. Red indicates likely camera clipping. Reduce exposure and inspect at 100%. Try **Reconstruct channels** on partially clipped areas, then adjust **Highlight roll-off** and **Highlight color blend**. Fully clipped areas have no surviving channel to guide recovery.
5. Click **P3** or **sRGB** under the image. **Auto** checks both the screen and the browser. The inspector and histogram follow the preview. The export setting is independent.
6. Open **Detail → Adaptive** and click **Auto** to measure noise in the full RAW. At high ISO, adjust **Multiscale** for larger patches of noise and **Protect skin** for portraits. Check texture at **100%** and turn on **Mask** while adjusting **Edge masking**. Bright areas receive more sharpening. [See the controls, sample RAFs and measurements](docs/raw-detail.md).

Earlier RAW edits retain their original rendering. Choose **Make linear copy** on a legacy RAW to try the new process with the existing history. Keep external DCP files with your projects so another browser can relink them.

[Camera color and Kelvin](docs/white-balance.md) · [Measured RAW chart results](docs/camera-check/README.md) · [Highlight reconstruction](docs/reconstruction.md) · [High ISO comparisons](docs/high-iso.md) · [Fuji timings](docs/fuji.md) · [RAW pipeline](docs/raw.md) · [P3 display check](docs/display.md) · [Nikon sample and credit](docs/scene-input.md#reproduction-and-observations)

On a noisy RAW, choose **Detail → Adaptive → Auto**. Check **[AI denoise](docs/raw-detail.md#ai-denoise)** at 100% to compare smooth shadows and fine texture. The optional local model uses the Blood noise estimate.

## Point Color and Skin

**Editing a high-ISO portrait?** Open the [local RAW comparison](https://svelo.nachoestevo.com/portrait/) and click a cheek or eyelash. Compare two versions of **Protect skin** with the same noise settings, then see the separate effect of **Skin** color uniformity. The file stays out of the library. [Six camera files, results and limitations](docs/portrait-raw.md).

![Point Color in Skin mode with a sampled cheek, three uniformity controls and a subject selection button](docs/images/skin.jpg)

1. Press **D**, choose **Skin** and click **Try a sample portrait** or use your own photo. Sample a cheek in even light. Svelo uses the person's own color as the reference. It starts at 45% hue uniformity, 24% chroma uniformity and zero lightness uniformity to keep natural shading. No blur is applied.
2. Click [Limit to face](docs/face-check/README.md) or **Limit to subject**. Press **O** to switch between the selected range and the result. For spill onto hair or clothing, open **Refine range** or edit the generated mask with **M**. Try **Amount** to blend the whole adjustment.
3. On a color RAW with **Detail → Adaptive** luminance reduction, try **Recover texture** at 100%. It follows the Skin sample, Amount and mask. [See the stage-light tests](docs/portrait-raw.md#recover-texture).
4. For arbitrary colors, choose **Color** and adjust hue, chroma and lightness independently. Add up to six samples. The eyedropper next to a hex value replaces a reference. You can also pin a patch with **I** and choose **Edit this color**.

| [Check the skin selection](docs/images/skin-selection.jpg) | [Select a subject](docs/images/subject.jpg) |
| --- | --- |
| ![The sampled range limited to the person](docs/images/skin-selection.jpg) | ![Subject mask on a hiker](docs/images/subject.jpg) |
| [Isolate the sky](docs/images/sky.jpg) | [Shape a radial mask](docs/images/masks.jpg) |
| ![Sky selection on a landscape](docs/images/sky.jpg) | ![Radial mask on dunes](docs/images/masks.jpg) |

## Masks

Press **M** and choose [Subject, People or Sky](docs/subject.md). Click an object or [drag a box around it](docs/masks/objects.md). Select one face, hair, skin, clothing or another portrait region. The arrow next to **Sky** also offers **Water**, **Vegetation**, **Buildings** and **Mountains**. Every selection becomes an editable brush mask.

[Combine up to six masks](docs/masks/combine.md). Add, subtract or intersect other selections, sample hue and light from the original or refine with a pressure-sensitive brush. Try intersecting **Water** with a linear gradient to adjust just the distant reflections. **O** toggles the overlay. **Shift O** cycles through red, aqua and white on black. [See real-photo comparisons](docs/masks/results.md) for common misses.

![Adjust a band of water with a linked linear gradient](docs/images/mask-combine.jpg)

### [Replace a sky](docs/sky.md)

Choose **Masks → Sky → Replace sky**. Drag one of four skies into place or add your own. Set exposure, blend and foreground light, then refine the selection with the brush. The original stays intact.

![Rose over Fitz Roy with the sky controls open](docs/images/replace-sky.jpg)

## Patch

**Retouch (Q)** opens Patch, Heal and Clone in both workspaces. In Develop, choose **[Find wires](docs/optics.md#remove-a-wire-or-a-small-distraction)**, switch between **Show wires** and **Preview**, then apply the lines you want. [See thin and parallel wire results on 440 photos](docs/reconstruct/cables.md). Undo restores the whole batch. For a small spot, tap once with **Patch → Auto**. You can move a pin and refine the path later. Choose **Remove in Compose** to open the object selection tools directly, or find them with **Cmd/Ctrl K**. In Compose, each stroke creates a separate layer above the selected photo. Toggle its eye to compare, lower its opacity or mask the edges.

[**Try Remove in Misty Forest**](https://svelo.nachoestevo.com/?example=remove) or start with your own photo in Compose. Press **Q** and choose **Remove → [Quick brush](docs/reconstruct/brush.md)**. Paint over a small object and release to preview the repair. For larger objects, choose **Object**, drag a box around the distraction, brush in its shadow with **Add**, then choose **Auto fill** for a suggested preview or **Preview** to start with Smooth. Try **Smooth** for sky, **Texture** for foliage or [**Generate**](docs/reconstruct/README.md) for a neural fill based on the surrounding photo. For roof tiles, railings or siding, **Natural** can [continue a visible pattern](docs/reconstruct/patterns.md). Compare **Detail** and **Soft** on demand. Press **C** to compare, then **100%** to inspect the repair before choosing **Apply**. The repair goes on a separate layer.

**When people overlap.** Draw a tight box around the person to remove. Check the red mask, especially hands and feet. If it grabs a neighbor, choose **Try another selection** or brush with **Erase**. The turquoise overlay protects erased details even inside the margin. **Add** puts them back into the selection. Generate borrows texture from nearby areas and follows perspective when enough visible edges agree. Leave a strip of the same pattern on both sides. Check windows, railings, lettering and the visible parts of objects at full zoom. See the [440-photo comparison](docs/reconstruct/refinement.md) for measured tradeoffs.

[Try the three wires over Shinjuku](https://svelo.nachoestevo.com/?example=patch). Open a copy and press **Q**. Each wire has its own path. Toggle a repair to check the lettering behind it at 100%.

![A split view of the Shinjuku signs before and after removing three overhead wires](docs/images/patch-examples.jpg)

In Develop, [**Wire preset**](docs/reconstruct/wire-preset.md) can follow a hanging cable from a single straight drag. It fits the curve and width where both ends are clear. Choose **Freehand** for a sharp turn or click once for a small spot. Use **[** and **]** to set the width just beyond the edges. For a 3 px wire, [try 5–6 px](docs/optics.md#choosing-a-brush-width). **Auto** samples the surroundings. If a wire crosses a repeating pattern, try **Heal** or **Clone** and Alt-click a matching source. Each photo holds up to 16 repairs. [See the controls, tests and limitations](docs/optics.md).

## Deliver a photo

- Open the filename menu and choose [Soft proofing](docs/proof.md) to simulate a lab and paper ICC profile, inspect gamut warnings, create a print copy and save a comparison sheet. The simulation stays out of the exported image.
- Use **Export** for full size or a long edge. JPEG and PNG support print-density tags and a physical-size preview. Changing ppi alone leaves pixel dimensions unchanged. [Prepare a lab print](docs/lab-workflows.md).
- For HDR grading, choose [**OpenEXR · 32-bit linear RAW**](docs/linear-raw.md) in Develop to preserve negative and above-white samples before tone mapping.
- For high precision, choose [**PNG · 16-bit** or **TIFF · 16-bit**](docs/raster.md). Select sRGB or **Display P3** to match your intended delivery. Both outputs use the same linear camera samples on new RAW edits. [RAW and precision guide](docs/raw.md).

[Color inspector](docs/images/inspector.jpg) · [Saved LUTs](docs/images/luts.jpg) · [Library](docs/images/library.jpg) · [Three-way grading](docs/images/grading.jpg) · [Print export](docs/images/export.jpg) · [Mobile crop](docs/images/mobile.jpg)

## Looks and LUTs

To use another photo as a reference, choose **Color → [Color match](docs/color-match.md)**. Match tone, palette or both. Adjust the amount, compare against the current edit and apply once. Svelo keeps the curves and color wheels editable and discards the reference.

| Goal | Use | What travels |
| --- | --- | --- |
| Keep an editable grade | **Presets → Save preset** | Global light, color, curves, calibration, LUT reference, detail and effects. Crops and masks stay with each photo. |
| Bring a look from another app | **LUTs → Import** | A text-based 3D `.cube` from 2³ to 65³, up to 32 MB. Svelo applies it after global color with 0–100% intensity. Choose the table’s [sRGB or Display P3 primaries](docs/cube-spaces.md). |
| Keep a reusable color transform | **LUTs → Save LUT** | A named 33³ table in this browser. Applying one replaces global color so the grade is applied once. Geometry, masks, detail and effects remain. |
| Share a look | **LUTs → Export .cube** | The current global color, including the selected LUT at its current strength. Spatial effects and local adjustments require an image export. |

For scene-linear RAWs, the portable LUT contains the creative look after development. Use a preset to carry exposure, white balance, primary calibration, linear tone controls, saturation and vibrance. Keep the project for a complete edit.

Global Point Color edits and monochrome mixing travel in a LUT. A sample tied to a mask stays with its photo. Presets and sync keep existing local samples and warn before applying a grade that would exceed the six-sample limit.

You can rename LUTs. Removing a referenced LUT archives it so existing edits and presets can still render. Restore it from **Archived LUTs**. For large exposure boosts, a preset retains the exact settings while a uniform 33³ table can shift shadow tones. [See the measured difference](docs/color-accuracy.md).

## Controls worth exploring

- **Tone curve** supports a master curve and red, green and blue channels. Click to add points and double-click a point to remove it.
- **Color mixer** covers eight overlapping hue bands. Choose a band present in the photo. **Color grading** separates shadows, midtones and highlights. Hue takes effect with saturation, and Balance redistributes the three zones.
- **Calibration** changes the hue and saturation of RGB primaries in linear light. **Detail** separates luminance and color noise on scene-linear RAWs. Recognized X-Trans files also get directional sharpening. Older edits keep **Classic** processing.
- **Monochrome** mixes the three channels without discarding the color edit. Increase **Grain** under Effects to reveal size and roughness.
- **Clipping** can be switched on separately for shadows and highlights at the corners of the histogram. These are tonal warnings. The inspector ignores the warning colors, comparison divider and mask overlay.
- **Settings** offers six accent colors, four canvas backgrounds, reduced motion and shortcuts. Laguna is the default accent. The background never becomes part of the image.

<details>
<summary><strong>Keyboard shortcuts</strong></summary>

| Keys | Action |
| --- | --- |
| E · D · R · M · P · L · H | Edit · Point Color · Crop · Masks · Presets · LUTs · History |
| Q · [ / ] | Open or close Retouch · Resize a patch or [brush](docs/masks/painting.md) |
| O · Shift O in Point Color or Masks | Toggle the selection preview · Change preview style |
| I or Shift-click in Edit | Pin a color sample |
| C · hold `\` · J | Split comparison · Original · Clipping warnings |
| F · G · B | Focus · Filmstrip · Library |
| ← / → · 1–5 · 0 | Previous / next · Rate · Clear rating |
| + / − | Zoom in / out |
| ⌘ O · ⌘ S · ⌘ E | Import · Projects · Export |
| ⌘ C · ⌘ V | Copy · Paste settings |
| ⌘ Z · ⇧ ⌘ Z | Undo · Redo |
| ? | Shortcut guide |

Use Ctrl in place of ⌘ on Windows and Linux.
</details>

## Support and limits

| Area | Current support |
| --- | --- |
| Browser | WebAssembly, WebGL 2 with hardware acceleration, IndexedDB and local storage. [Tested on macOS](docs/browser-check/README.md) with Chrome, Brave, Firefox and WebKit. Mobile checks include iOS Simulator and emulated touch layouts. |
| Import | JPEG, PNG, WebP and AVIF through browser decoders. The [16-bit reader](docs/raster.md) supports PNG and classic RGB TIFF in sRGB or Display P3. HEIC and HEIF depend on browser and OS. LibRaw handles supported camera formats, including tested CR2, ARW, NEF, RAF and generated DNG fixtures. Model, shooting mode and compression matter. |
| Export | Tagged sRGB JPEG and PNG. WebP and 16-bit exports depend on browser and GPU capabilities. Tagged 16-bit PNG and TIFF support sRGB and Display P3 for individual photos and batches. Use OpenEXR for scene-linear RAW and layered PSD for rasterized Compose layouts. Source EXIF is omitted from rendered photos. |
| Color | New RAWs use a floating-point linear P3 transform. Native P3 preview depends on browser and display support. Tagged P3 JPEG, PNG and WebP can retain their gamut through browser decoding. [Printer proofing](docs/proof.md) accepts sRGB and Display P3. The preview is SDR. |
| Library | Original plus up to 80 history steps per photo. Editing from an earlier step replaces later steps. The studio can continue in memory when browser storage fails. |

**Keep your original files and download finished work.** IndexedDB holds the library, imported camera calibrations and LUTs. Local storage holds album names and membership, presets and interface preferences. Reopen the same browser profile, host and port. Changing origins opens a different library. Clearing site data removes local work.

If the preview fails, check WebGL 2 and hardware acceleration. If an export runs out of memory, reduce the long edge. Tiled rendering still needs a decoded original. The 16-bit encoder streams rows, while the browser encoders need an output canvas. See [verification and troubleshooting](docs/validation.md).

## Development

### Run locally

On macOS, double-click **Open Svelo.command**. On any platform with Node.js 22 or later and npm, run the following from the project folder.

```sh
npm start
```

Open [127.0.0.1:4173](http://127.0.0.1:4173/). No package installation or Blood compiler is needed to use the editor. The server listens on the loopback interface. Keep the terminal open while you work.

### Build and test

Production deploys from `main`. Run `npm run build:site` and `npm run preview` to inspect the static build. See [Vercel deployment and checks](docs/deployment.md).

The checked-in WebAssembly module was built with [Blood 0.0.24](https://github.com/anomalyco/blood/releases/tag/v0.0.24), a pre-alpha toolchain. Rebuilding also needs `wasm-ld` on PATH, at `engine/.tools/bin/wasm-ld`, or through `BLOOD_WASM_LD`.

```sh
(cd engine && blood check && blood test --release && blood lint)
npm run build
npm test
node tests/color-accuracy.mjs
```

For an optional [browser test run](docs/validation.md#automated-browser-checks), start the studio and run `node tests/browser-suite.mjs chrome webkit --stress` with a separate Playwright installation. To verify the five gallery projects, run `node tests/examples.mjs`.

The [Blood engine](engine/src/) meters RAW previews, estimates noise from native camera samples, computes camera and white-balance transforms, blends HueSatMaps, builds a 4,096-sample tone response and a separate creative LUT, and computes the RGB histogram. The [GPU renderer](render/) applies spatial filtering, color, masks and effects. A bounded window draws high-resolution zooms. The [test report](docs/validation.md) includes browser checks, measurements and reproduction steps.

The bundled [LibRaw decoder](assets/raw/README.md) with [parallel X-Trans support](assets/raw/xtrans/README.md), [Little CMS proof engine](assets/proof/LICENSE) and [selection models and runtime](assets/subject/NOTICE) handle camera files, ICC conversions and interactive masks. They load from the same origin as the editor. Svelo requires no cloud inference, account or external CDN.

### Research notebook

- [Color science and product decisions](docs/color-science.md) compares workflows in Adobe, Capture One, Fujifilm and darktable.
- [Camera profiles](docs/profile-analysis.md) surveys 4,304 local DCP headers and their declared processing stages.
- [Accuracy](docs/color-accuracy.md) tests exposure, neutral preservation and interpolation.
- [Paper comparison](docs/paper-comparison.md) simulates five lab profiles on 4,913 colors.
- [Roadmap](docs/ROADMAP.md) covers project portability, selective color, RAW, proofing and retouching.

## License

**Svelo is free to use for personal and commercial work.** You can edit client photos, use the bundled LUTs in other editors and sell your finished images without crediting Svelo. You retain your rights to your photographs.

The [Svelo Studio License](LICENSE.txt) reserves the rights to the original code, model, artwork and standalone filters. The public repository lets you inspect the implementation and run your own local copy. Republishing the app, operating a hosted copy for others or redistributing a LUT pack requires separate permission.

### Third-party materials

The components below keep their own licenses. The deployed [credits and licenses](https://svelo.nachoestevo.com/credits/) include the notices and upstream sources.

| Component | Terms and sources |
| --- | --- |
| Camera decoding | [wlibraw and LibRaw notices](assets/raw/README.md#notices), [modified X-Trans decoder and rebuild instructions](assets/raw/xtrans/README.md#license) |
| Selection and inference | [Model sources and modifications](assets/subject/NOTICE), [Apache 2.0](assets/subject/LICENSE), [SkySeg MIT](assets/subject/SKY-LICENSE) |
| Color management | [Little CMS](assets/proof/LICENSE), [WASI notices](assets/proof/WASI-NOTICES), [sRGB](assets/profiles/srgb.js) and [Display P3](assets/profiles/p3.js) profiles by Clinton Ingram under CC0 |
| Fonts | [DM Sans](assets/fonts/OFL.txt) and [eight Compose typefaces](assets/fonts/compose/sources.md) under SIL Open Font License 1.1 |
| Photography | [Sample photographers and Unsplash sources](assets/photos/sources.md), [sky photographs under CC0](assets/skies/README.md) |

[Tool switcher inspiration by Fabian Albert](https://x.com/fabiuix/status/2136933518768795814)
