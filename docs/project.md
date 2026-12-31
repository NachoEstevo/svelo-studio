# Projects and batch export

## Move a photo between devices

Svelo also opens existing `.luma` and `.luma-sidecar` files. Your browser library, presets, display preferences and original files stay in place.

1. Press **⌘ S** on macOS or **Ctrl S** on Windows and Linux. You can also click the filename beneath the image and choose **Projects**. The dialog shows the current photo and the browser’s storage estimate when available.
2. Choose **Save project** for a `.svelo` file with the original, source metadata, rating, current edit, undo and redo history and all LUTs referenced by any step. A project containing a RAW file requires a compatible RAW decoder when reopened.
3. Choose **Save sidecar** for a smaller `.svelo-sidecar` without the original image. Keep the exact original beside it. The sidecar still carries referenced LUTs and masks. Recompressing or changing metadata on the original changes its bytes.
4. Drop a single project file onto the studio, use **Import**, or choose **Projects → Open project, sidecar or shoot**. For a sidecar, select the original when prompted. Renaming the original is fine.
5. If prompted, select each missing camera profile. Review the filename and number of history steps, optionally add used presets to your preset list, then choose **Open copy**. Opening always adds a separate photo. A matching LUT can be reused. Other tables receive independent identifiers and unique names. Presets are reconstructed from the named steps on this photo only.

Keep any external `.dcp` files with the project or sidecar. Both formats link them by name and SHA-256 hash, including profiles used only in undo or redo steps. Svelo stores normalized profile data locally in this browser. On another device, relink each missing file using the same bytes. A renamed file works. A different profile with the same name fails verification. An [embedded DNG profile](camera-profile-input.md) travels with its RAW original.

If an older browser library has only the camera matrices, Svelo may request the same DCP again to read its [HueSatMap](huesat.md). A history step that uses a map requires a supported table in that profile. Opening stops if the table is unavailable. Presets and copied settings leave each destination photo’s camera profile and map switch in place.

Keep the downloaded file as a backup. Browser edits after a download stay in the local library. Save a new project to update the backup. Opening a project never writes to the original on disk.

### Recovery and compatibility

Before trying an alternate grade, open **Projects → Local recovery point → Create point**. This keeps one checkpoint for the current photo, including LUTs and full history. **Recover copy** opens the checkpoint as a separate photo even if later edits replaced the redo branch. **Replace point** atomically updates it. Removing the photo or clearing browser data deletes its checkpoint. Download a project for an independent backup.

Renderer 22 preserves the subpixel width and opacity measured by [Find wires](optics.md) on qualifying photos. A repair retains its appearance when opened on a different device. Moving it, resizing it or switching modes discards the original measurement. Earlier projects retain their previous rendering. Newly saved projects and sidecars require a version 22 reader.

Renderer 21 stores the optional [AI denoise](raw-detail.md#ai-denoise) switch per history step. Earlier edits open with the switch off.

Renderer 20 stores the light loss measured along faint wires in qualifying [Auto patches](optics.md). The measurement travels with the repair so a different preview size, monitor or zoom level does not change it. The studio measures again when you move the patch, resize it or switch back to Auto. Earlier patches keep their existing result on opening.

Renderer 19 keeps new [brush and automatic masks](masks/painting.md#mask-position) attached to the photo during straightening, perspective and lens corrections. Earlier masks keep their saved frame positions. A project can contain both kinds.

Renderer 18 improves fine detail where new automatic patches cross an edge. Earlier repairs keep their original behavior. Renderer 17 supports brush widths below 1% of the short side. Version 16 introduced [linked masks](masks/combine.md), local highlights, tint and density. Version 15 added [signal-aware noise reduction](iso-check/README.md) and version 14 added explicit LUT color spaces. Earlier LUTs keep their original interpretation.

Version 13 preserves the original recovery method for older RAW edits. Version 12 introduced [sky replacement](sky.md), version 11 added [patch paths](optics.md), version 10 added [16-bit raster sources](raster.md) and shared brush histories, and version 9 added [DCP rendering options](profile-look.md). The [shoot tests](../tests/shoot.test.js) reopen a mixture of versions and check for undeclared features.

Renderer version 8 adds opt-in **Recover texture** for Skin points. An absent flag keeps earlier edits unchanged. On a synthetic X-Trans chart, all four combinations of the v6 and v7 protection flags produced identical PNG16 bytes before and after this change within Chrome and within WebKit.

Renderer version 7 refines **Protect skin**. Reopening an older project keeps the filter originally used for each history step. To try the new filter with the same settings, turn **Protect skin** off and back on. **Auto** in Detail also uses the new filter when protection is active. A version 6 X-T10 project at ISO 4000 produced byte-identical Display P3 PNG16 exports at a 2048 px long edge before and after the upgrade in Chrome and WebKit, checked separately.

Version 6 introduced **Multiscale** and **Protect skin**. Both start off when opening an older edit. A version 5 X-T4 project also retained its Display P3 PNG16 output in both browsers.

Version 5 records [Adaptive or Classic detail](raw-detail.md) and each slider value per history step. Earlier edits keep Classic. A preset or batch sync copies the values and keeps each destination's processing mode. **Auto** stores its result as one edit. The sharpening mask is temporary.

Version 4 added the **HueSatMap** switch per history step. External DCP tables stay out of project files. Versions 1–3 open with the switch off, even when the original or linked profile contains compatible maps. **Before** and **Reset all edits** use the profile and switch recorded in the original step.

Version 3 introduced camera profile selections and Kelvin white balance. The reader also opens version 2 scene-linear and tagged P3 projects and version 1 projects with the earlier process. Changing the preview gamut leaves history intact. **Make linear copy** preserves the earlier RAW as a separate photo.

A project stores a format identifier, a renderer version, a length-prefixed JSON manifest, binary RGB tables and an optional original. Repeated mask bitmaps are stored once. The manifest is limited to 64 MiB. The original and table blocks sit outside that limit. SHA-256 checks on the manifest, tables and original detect truncated or altered transfers. These checks do not identify the file’s author.

The reader checks history structure, source dimensions, curve and color settings, mask links and table dimensions. Missing optional controls in earlier snapshots receive their default settings. An incompatible renderer version stops the import. Keep the application release alongside projects when long-term reproducibility matters.

Originals, history, ratings, thumbnails, relinked profiles and LUTs are imported in a single IndexedDB transaction. If it fails, clear space elsewhere and retry from the downloaded file. Editing in memory is temporary when browser storage is unavailable. A thumbnail interrupted by a reload is rebuilt when the photo is opened. Optional preset copies live in separate browser preferences and can be recreated from the retained history.

## Save a shoot for editing

Press **B**, select at least two photos and choose **Save shoot**. A [referenced shoot](shoot.md) keeps all selected edits, ratings and LUTs in one `.svelo-shoot` file. Keep the exact originals and external DCPs alongside it. Open the file through **Projects**, **Import** or drag and drop. Select a folder or individual files for missing sources and review the matched copies before opening.

## Export a shoot

Press **B** and select photos using the checkboxes. **Select all** toggles the current filtered set. Changing a filter keeps existing selections, with a hidden count in the footer. Choose **Export** and review every output name. Visible photos follow the current sort order. Hidden selections follow in selection order.

- **File names** accepts `{name}` for the original stem, `{n}` for a three-digit sequence and `{stars}` for the rating. For example, `Shoot-{n}-{name}` produces `Shoot-001-Dunes.jpg`. Duplicate names receive numeric suffixes.
- Select full resolution or a long edge. A smaller original keeps its native size. JPEG and PNG offer print density. WebP, [16-bit PNG and 16-bit TIFF](raster.md) appear on supported systems.
- **Start export** processes each original with its own settings. Only one source is decoded for the queue at a time. The current editor preview remains available behind the dialog.
- **Cancel** stops scheduling work. A running decode or browser encoder can take time to return. **Resume** continues unfinished files. **Retry failed** leaves successful outputs intact.
- Choose **Download ZIP** for all ready images or **Save** on a row for one file. A partial ZIP includes the completed files only. Keep this dialog open until you download the results. Closing it releases the temporary output list.

Svelo [streams large ZIPs](batch-zip.md) in 1 MiB blocks into temporary browser storage when available. ZIP64 supports archives over 4 GiB. Each image must be smaller than 4 GiB. A browser with limited storage can deliver the selection in separate complete ZIPs. Download each part before choosing **Next ZIP**.

## Verification

Run `node --test tests/project.test.js tests/profile-map.test.js` to exercise handoff, corrupt-file rejection, older snapshots, DCP relinking, masks, LUT collisions, file names and archive checksums. For a browser check, save a project with a masked Skin sample and a custom LUT, then open it in a fresh profile, reload, compare the rendered pixels and step through history. Export a sidecar and try a different original before selecting the matching file.

The reference Chrome and WebKit checks compared every preview pixel across a fresh origin and profile after restoration. The fixture included a history state predating the new color controls. Both matched within the same browser. A forced source-read failure left the other exports ready and retry restored the missing output. Independent ZIP checks verified file names, CRCs, image dimensions, 8-bit PNG at 300 ppi and 16-bit PNG at 360 ppi.

## Long mask histories

Svelo keeps the original and the last 80 revisions. Every working copy has its own editable points. Completed brush strokes and matte images shared by several revisions occupy a single entry in IndexedDB and in portable projects. The thumbnail has a separate revision key so that an interrupted write or a new edit after Undo cannot show an old branch as current.

The [isolated history test](http://127.0.0.1:4173/tests/mask-history.html) applies 80 strokes to six masks using one sky selection. It waits for each commit, reloads the library, checks the sidecar, restores an intermediate selection and branches at step 44. On the M4 Pro, storing distinct paths once reduced the Chrome serialized history from 2,748,953 to 388,210 characters. Median committed write time went from 10.9 to 1.6 ms. WebKit went from 2,981,929 to 621,186 characters and 7.0 to 2.0 ms. These numbers depend on the PNG encoder, storage and stroke length.
