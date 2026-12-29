# Svelo roadmap

[Try five editable photographs](examples/README.md) to see the current tools together. Compare each edit, then open its history and adjust the individual steps. The technical notes below separate measurements on local files from work that needs a camera, display, phone or print in hand.

## Available on main

| Area | Workflow | Check |
| --- | --- | --- |
| [Compose](compose.md) | Switch with Shift C. Mix up to 64 photo, paint, text, fill and adjustment layers. Use gradients, outlines and shadows. [Clip a photo into editable text](https://svelo.nachoestevo.com/?example=type). | [Layer rendering](compose-render.md) covers all 16 blend modes, clipping pairs, cancellation, transparent edges and banded PNG export up to 100 MP. |
| [Progressive RAW](compose-document.md#start-editing-while-the-raw-develops) | Edit on a full-size canvas while the original PNG16 is prepared in a worker. | First-frame pixels, immediate edits, full-depth layer data, archive, undo and reload on two camera files. |
| [Live P3](compose-render.md) | Match the Develop space, including GPU effects, blend previews and masks. | Two color patches, tagged uploads and synchronized drag tests in Chrome and WebKit. |
| [Editable masked type](compose.md#erase-or-edit-a-title) | Choose a bundled variable font, use E to erase a letter, or duplicate Smart Text. | [Font tests](../tests/compose-fonts.mjs) cover on-demand loading, weights and identical PNG exports after reopening in Chrome and WebKit. Linked text keeps independent masks. |
| [Layered PSD](compose-psd.md) | Download visible pixel layers with a tagged sRGB profile and a merged image. | Read layer records, transparency, Unicode and ICC data independently. |
| [Linear HDR](linear-raw.md) | Export a single scene-linear RAW as Float32 OpenEXR with sRGB or P3 primaries and a D65 white point. | Known negative and above-white values, full-image FFmpeg readback, crop, orientation and tile seams. |
| [Linear export](compose-deep.md) | Inspect linear blending and export an sRGB or Display P3 PNG at 16 bits per channel. | Test all 65,536 codes, translucent pixels, clipping, 16 blend modes and the color-managed comparison in Chrome and WebKit. |
| [Groups and linked photos](compose-document.md) | Transform and mask groups up to four levels, mask an adjustment, compare a Develop revision and update one or more copies. | Protect masks on changed crops, preserve locked layers and test archive storage, undo, reload and mobile layout. |
| [Layer masks](compose-selection.md) | Use High detail up to 3,072 px and 8 MP. Click or box a subject, isolate hair, a face or a landscape region and refine with a brush. Put editable type behind the foreground. Export the cutout or a clipping pair separately. | Compare mask pixels against Develop. [Portrait edge tests](compose-matte.md) cover 100 portraits and 470 scenes. Verify mask coordinates after a flip, touch gestures and local recovery. |
| [Layer projects](compose-document.md) | Reopen from the library or download a portable composition. Start over with a blank canvas or a fresh Develop rendering. | Reopen a Nikon D810 project, limit decoded previews as the stack grows, preserve fine mask edges, interrupt saves and verify two-tab conflict handling. |
| [Point Color and Skin](color-science.md) | Choose up to six references. Adjust hue, chroma and lightness in OKLCH, refine the feathered range and limit a correction to a mask. Start with a person's own skin tone. | Red hue wrap, neutrals, skin lightness, same-colored background, independent samples and global LUT round trip. |
| [Subjects and people](subject.md) | Click a subject or [drag around a small object](masks/objects.md). Choose one face or a portrait region. | 1,500 distinct public images across the four selection sets, half reserved for evaluation. On 200 small subjects in Chrome, mean overlap rose from 55% with a center click to 69% with a box. [Face tests](face-check/README.md) cover six high-ISO RAWs and 70 JPEGs. |
| [Landscapes and sky replacement](sky.md) | Select sky, water or vegetation. Position and blend one of four skies or a local photo. Adjust edge placement and foreground light. | [260 sky images and 60 negative controls](masks/results.md) for evaluation. Mean overlap on 160 difficult horizons reached 89.54% in Chrome. [44 camera RAWs](masks/sky-raw.md) include [small birds, snow and branches](masks/sky-raw-samples.md). |
| [Linked masks](masks/combine.md) | Add, subtract and intersect live selections. Combine brushes, gradients, hue, lightness, opacity and local edits. Inspect the result in three overlay styles. | [Brush response and alignment](masks/painting.md) with up to six layers, 80 prior strokes, pressure input, rotated crops and lens correction. Gesture checks cover cancellation, undo and reload. |
| [Retouch in Compose](compose.md#retouch-a-photo) | Press Q for Patch, Heal and Clone on separate layers. Resize with Alt/Option + scroll. | [Browser tests](../tests/compose-retouch.mjs) check undo, redo, reopening and a tiled P3 PNG16 export. [Layer tests](../tests/compose-retouch.test.js) cover transformed photos, group copies and overlapping strokes. |
| [Remove in Compose](compose.md#remove-an-object) | Open from Develop or Compose, mark a distraction, brush the outline and compare Smooth, Texture and [Generate with perspective](reconstruct/geometry.md). | [Browser tests](../tests/compose-remove.mjs) cover preview, cancel, undo, rapid taps and independent layers. [Smooth and Texture checks](compose-selection.md#compare-smooth-and-texture) cover 160 held-out occlusions. |
| [Heal selection](compose-selection.md#remove-a-small-object) | Trace a distraction and choose Heal selection to cover it on a separate layer. | 578 of 600 disk repairs and 296 of 300 irregular repairs improved on the marked photo in each of Chrome and WebKit. Full-depth P3 gradient, source geometry, undo and export checks passed. |
| [Optics and repair](optics.md) | Trace a perspective guide, adjust radial distortion and color fringes, or trace a wire with Patch and opt into automatic centering. Set a source for Heal or Clone. | Preview, native zoom and tiled export agree on tested fixtures. [12,072 repairs on 1,509 photos](optics.md#choosing-a-brush-width) per browser and width. A 6 px brush for 2.7 px wires reduced error on the synthetic marks by about 85%. |
| [Looks and LUTs](cube-spaces.md) | Mix monochrome channels, tune grain size and roughness, and import or save sRGB and P3 LUTs. | Local corrections stay with the image. A grade that exceeds the six-sample limit stops before replacing edits. |
| [Camera files](raw.md) | Develop supported RAWs to linear camera data. Meter and adjust signed, extended-range values before rendering. Reopen older edits or develop a copy. | Real CR2, ARW, NEF and RAF smoke tests. Generated DNG ramps and a color outside sRGB survive the relevant high-precision path. |
| [DCP HueSatMap](huesat.md) | Toggle the camera color correction independently of the profile matrices. | Linear and sRGB value lookup, one or two tables, Blood meter, P3 preview and PNG16 export. |
| [DCP rendering](profile-look.md) | Enable the look table, natural spline tone curve or baseline exposure offset separately. | 4,296 RGB profiles, six real camera files and P3 PNG16 comparison against Blood. |
| [Camera color](white-balance.md) | Select a matching dual-illuminant profile, set Kelvin and tint, sample a neutral or restore recorded gains. | Reversed illuminants, analog gain, body calibration, spectral reference and DCP relinking. [Eight chart RAWs and an independent Core Image comparison](camera-check/README.md). |
| [Channel reconstruction](reconstruction.md) | Estimate missing color in partially saturated camera channels. | [Public RAWs and exposure brackets](recovery-check/README.md), conflicting edges, complete clipping, zoom and tile seams. Reduced channel error on 32 of 33 native crops. |
| [Fujifilm X-Trans](fuji.md) | Edit the linear preview during full-quality development. | Parallel full development matched every serial 16-bit sample on an X-T1, X-T2, X-T4 and X-T5. The X-T4 took 2.30 s in Chrome and 2.29 s in WebKit in the direct decode test. [Separate peak-memory and batch tests](fuji-pressure.md) cover four bodies. |
| [RAW portraits](portrait-raw.md) | Compare isolated grain, fine contrast and sampled skin color on a movable native crop. Earlier edits keep their original filter. | Six real portraits from Sony, Fujifilm and Nikon at ISO 2000–12800 in Chrome and WebKit. |
| [High ISO](high-iso.md) | Reduce coarse noise, retain hair and fabric texture and adjust skin protection. | [Paired exposures](iso-check/README.md) include seven independent scenes. Auto lowered mean brightness error in flat areas by 5.37% and texture error by 3.46%. |
| [Adaptive RAW detail](raw-detail.md) | Measure the photo, control luminance and color noise separately and inspect directional X-Trans sharpening at 100%. | Synthetic noise, fabric, slanted edges, tile seams, X-H1 and X-T4 controls, and a P3 PNG16 project round trip. |
| [Display and delivery](display.md) | Check native P3 presentation, switch between sRGB and P3, inspect in Lab D65 and deliver [tagged 16-bit PNG and TIFF](raster.md) individually or in batches. | Browser compositor patch, out-of-sRGB color, P3 import and re-export, 64 independent TIFF inputs and full-resolution 16-bit ramp checks. |
| [Soft proofing](proof.md) | Load a printer ICC profile and optionally a monitor profile. Set intent, black point compensation, paper simulation and gamut warnings. Create a separate print copy. | [Five profiles](paper-comparison.md), six intent/profile combinations, sRGB and P3. All 354,024 channel values agreed between native and WebAssembly builds. Proofing leaves the delivery file untouched. |
| [Project exchange](project.md) | Save a portable photo, a sidecar, a [shoot with referenced originals](shoot.md) or a recovery point. | Restore 128 photos, validate versions 1–20, reject corrupt data and verify original and profile identity. |
| [Batch delivery](project.md#export-a-shoot) | Search and rate a library, sync global edits and export a selection with names, progress, cancel, resume, retry and ZIP. | Selected files keep their own geometry and local adjustments. Successful files survive a failed item. [ZIP64, quota recovery and separate parts](batch-zip.md). |
| [Offline editing](offline.md) | Install the editor and save RAW tools, masks and examples locally. | Chrome and WebKit reopen after the server stops, reject incomplete updates and restore missing assets. |
| [Local folders](folders.md) | Open photos or a folder from the welcome screen. Review subfolders, switch albums, rescan or export to a directory. | Synthetic picker tests with real file IO cover duplicate detection, collisions and cancellation. |
| [Browser storage](library-recovery.md) | Check storage estimates, request persistence and export independent backups. | Denied or unavailable permissions leave the backup action accessible. |
| [Web release](deployment.md) | Push to main to publish the editor, guide and interactive examples. | Static build checks, public PNG export and offline reload. |
| [Performance and recovery](validation.md) | Use a reduced preview and a bounded native zoom window. Stop imports after the current file. Restore WebGL resources after a graphics interruption. | 24 MP synthetic timing, simulated graphics interruptions, [quota and conflicting save tests](library-recovery.md) and a [desktop and mobile browser matrix](browser-check/README.md). |

## Next checks

### Compose priorities

1. **Layer groups.** Extend group masks to painted selections and allow masked adjustments to follow group transforms. Measure peak memory on physical phones.
2. **Color-managed composition.** Extend the [linear export and preview](compose-deep.md) to non-text blur and AVIF inputs. Compare against calibrated P3 displays. Profile interactive editing while retaining the standard fast preview.
3. **Editable source updates.** A change to crop or lens geometry currently protects the existing mask by placing the new shot separately. Test automatic mask reprojection against hand-aligned revisions before offering it in place.
4. **Selection detail.** Extend the [portrait measurements](compose-matte.md) to fine branches, reflections and translucent fabric. Measure visible halos and background color spill on both light and dark backdrops at export size.

### 1. Photographs that still need manual correction

- Prioritize aircraft, thin branches, reflections and very narrow strips of sky. Compare visible changes on the foreground as well as mask overlap. Check low-confidence rejections against the negative controls before making the detector more permissive.
- Check small vehicles, touching faces and occluded skin on new reference masks. Track how much of a nearby person changes with **Limit to face**. Include mixed light, makeup, hair and a wider range of complexions.
- Check contrast loss on repeated details and test several vanishing directions in one selection. Compare real removal jobs against a second exposure with the obstruction moved. Include opaque wires across lettering and pattern repeats. The current objective repair scores use known marks added to real photographs.
- Extend the paired ISO and highlight tests to dark fabric, clipped hair, saturated stage lighting and moving foliage. Poor alignment can mask the effect of denoising or reconstruction. Fully clipped channels without useful neighbors remain unrecoverable.

### 2. Physical camera, display and print checks

- Repeat the public chart comparison with measured targets, both calibration lights and intermediate temperatures. Record the spectral data and black level for each body. Evaluate creative profile options separately from colorimetric accuracy.
- Measure actual P3 display output and neutral ramps with a colorimeter. The current tests measure rendered values, file tags and browser behavior. Delivery remains SDR.
- Compare proof copies with physical prints under controlled light. Record the paper, profile, rendering intent, lab correction settings and measured patch errors.

### 3. Long sessions on target devices

- Repeat the browser checks on physical iOS and Android devices, including pressure input, the native file chooser and saving to Photos. Verify installed macOS Safari separately.
- Measure input-to-display delay, peak memory, power use and throttling over long X-Trans batches. Compare worker counts while checking every output against serial development.
- Repeat interrupted saves, low-space imports, multi-part ZIP delivery and recovery on low-memory phones and nearly full devices. Confirm which files survive after the browser is closed.

[Verification notes](validation.md) list the current machines, sample files, limits and reproduction steps.
