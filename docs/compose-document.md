# Compose documents

Open a photo in Develop and press **Shift C**. Compose keeps a full-size PNG of the current edit, including its crop, masks and repairs. Later changes in Develop leave this snapshot intact. **Project → Add latest edit from Develop** places a new rendition above the selected layer.

## Start editing while the RAW develops

On a new scene-linear RAW composition of at least four megapixels, the first frame uses the Develop texture at up to 2,560 pixels on the long edge. The canvas dimensions are already full resolution. Add type, move a layer or make a selection while **RAW** shows progress. Fine texture and grain can change as the preview refines.

Svelo renders the full-size 16-bit Display P3 layer once. A separate worker compresses the PNG a tile at a time. Autosave, project downloads, final exports and tools that require original pixels wait for this file. The first preview never becomes a saved layer. Wait for **Saved locally** before closing the tab. Going back to Develop with no changes cancels background work. A saved composition always opens from its stored layers.

## Review a new Develop edit

Select the layer and choose **Update from Develop**. Compare the unmasked source thumbnails and confirm the change. When the same photo appears more than once, the checkbox updates all its unlocked copies together, including hidden copies. Uncheck it for a single layer. Undo reverts the entire update. Choose **Unlink** to freeze a layer at its current rendering.

The link is a local library identifier and a record of the original framing. No RAW file is added to the layer project. A portable composition still opens from its stored images on a different device. Use **Link to Develop** to replace an unmasked image with the active library photo.

Svelo checks crop position and size, straightening, rotation, flips, perspective, distortion and pixel dimensions. If framing changed, an unmasked replacement keeps its center and longest edge. A masked replacement with different framing or a missing link can only be added separately. The original mask stays on the previous layer. Review edges manually if edits changed the subject itself.

## Which file should I keep?

| Goal | Action | What you get |
| --- | --- | --- |
| Continue on the same device | Wait for **Saved locally** | The latest composition for this library photo in this browser profile and site |
| Reopen layers on another device | **Project → Save composition** or **Cmd/Ctrl S** | A portable `.svelo-compose` with images, masks, paint, text, fills, adjustments and the selected layer |
| Keep editing the sensor data | Save a `.svelo` project from Develop | Original photo and Develop history. Keep a separate composition file for your layers. |
| Share the finished picture | **Export** | A rendered picture at the selected size |

The portable composition includes hidden layers, invisible parts of images and any metadata in placed files. Check what you are sharing. Fonts are referenced by name. Keep both project files if you want to move a RAW workflow to another computer.

Develop sidecars, shoots and local recovery points also leave out the layer stack. In the library, filter by **Layers** to find each composition you need to save. When you select several photos for a shoot, the save dialog counts how many of them have layers.

**Project → Open composition** or **Cmd/Ctrl O** opens a layer file over the current workspace. Review the replacement prompt if you have an existing composition. The original photo and its Develop settings stay intact. Undo the replacement before leaving Compose to recover your previous layers. Undo history only lasts for this session.

## Start over

Choose **Project → Start over…** to replace this photo's local layer stack. Use **Save a copy first** to download a portable version before replacing anything.

- **Blank canvas** starts with one transparent paint layer. Choose a preset, enter custom dimensions or keep the current size. The Paint tool is ready for the first stroke.
- **Current Develop edit** starts with a fresh rendering of the current photo at its developed size, including the crop and repairs.

Choose **Replace layers** to apply the change. Both options preserve the original photo and Develop history. One Undo brings back the previous canvas, layers and masks while you remain in Compose.

## Layer controls

- **Stack.** New layers appear above the selected layer. Duplicates share the original image bytes. Lock a layer to protect its pixels, position and order. You can still rename, hide and unlock it. A document always retains at least one layer.
- **Canvas size.** Choose a preset or enter a width and height in pixels. The nine anchor positions determine which part of the old canvas stays fixed. The preview outlines the old bounds in gray and the new canvas in teal. Changing the canvas preserves every layer's scale and all pixels outside the visible area.
- **Paint.** Create a transparent paint layer. Use Size, Color and Opacity to draw or hold Alt to erase. Each completed gesture gets one undo step. Opacity stays uniform where a single stroke crosses itself. Paint layers use a raster up to 4,096 px on the long side and 12 megapixels, scaled to the canvas size at creation.
- **Adjustments.** Brightness, contrast and saturation affect the layers below the adjustment. Move the adjustment in the stack to change its scope or lower opacity to soften it.
- **Text.** Stroke and shadow settings stay editable. Keep a copy of any custom font you need on another machine.
- **Masks.** See [selection and edge controls](compose-selection.md). Paint and erase tools on a mask change visibility. A paint layer has its own color and transparency.

## Local recovery

On a large paint layer the next stroke can start while the previous PNG is encoding. Svelo buffers the points until the last stroke has committed, then applies them in order with a separate undo step for each. A short delay is possible. While saving, layer controls wait and the first keyboard action for undo, redo, save, export or returning to Develop runs after the pending paint is ready. Escape during a drag cancels that gesture. Cancel while saving stops outstanding work.

Each library photo has an independent autosave in IndexedDB. The first edit creates it. Layer selection alone does not trigger a write. A save updates the layer descriptions and only adds new media, dropping unused assets in the same transaction. Large images use 16 MiB blocks to stay below the browser's record size limit. The blocks and layer stack commit together. Older single-record assets still load. An interrupted transaction leaves the previous version intact. Undo can restore a deleted asset from memory.

If another tab saves first, Compose stops before overwriting it. Download your own revision as a separate composition, reopen the photo, then decide which file to use. If local storage is unavailable or full, save a portable file before leaving. Removing the photo from the library also removes its saved composition. Clearing site data or changing browser profiles can make local work unavailable.

If saving locally fails, check that the download actually finished before choosing **I have my copy. Leave**. A browser can decline the download or show a separate prompt. You can stay in the editor and download again. If you edit the composition after requesting a download, save the new revision too.

## Limits and format

| Resource | Limit |
| --- | --- |
| Canvas | 16,384 px per side and 100 MP total |
| Stack | 64 layers |
| Placed image | JPEG, PNG, WebP or AVIF, up to 256 MiB and 100 MP, subject to browser support |
| Mask | PNG with alpha, up to 64 MiB |
| Unique embedded resources | 512 MiB per document |
| Decoded export resources | 128 MP across visible images and masks at the requested size. Repeated assets count once at their largest use. |
| Layer description | 4 MiB of UTF-8 JSON per portable file |
| Text | 4,096 characters per layer |
| History | Up to 80 undo steps. Older steps can retain 128 MiB of additional assets, with at least one undo preserved. |

The portable format starts with the eight-byte identifier `SVCOMP01`, a four-byte little-endian manifest length and the 32-byte SHA-256 digest of that manifest. The manifest contains the layer stack in bottom-to-top order and a list of media entries. Each entry includes its MIME type, byte length and a checksum. The checksum is the SHA-256 of the concatenated SHA-256 digests of consecutive 8 MiB chunks. The unmodified media bytes follow in list order.

Read operations validate the header, manifest, references, supported settings, sizes, image headers and checksums. They verify incoming bytes even when reusing identical local media. An unreadable resource, unknown format version or failed decode leaves the current composition in place. Checksums detect corruption and do not authenticate an author. Local storage uses a separate versioned database, `svelo-compose`, with document and media stores.

## Reproducing the checks

Run `node --test tests/compose-document.test.js` for the model and archive. With a development server running via `node server.js`, run these in a separate terminal. The browser checks require local Chrome and Playwright WebKit. Set `PLAYWRIGHT` to the path of an external Playwright installation and `PORT` to the server port if needed.

```sh
node tests/compose-document.mjs --stress
node tests/compose-document-memory.mjs
node tests/compose-document-paint.mjs
node tests/compose-rapid-paint.mjs
node tests/compose-project.mjs
node tests/compose-document-raw.mjs /path/to/photo.NEF
QA_ENGINE=webkit node tests/compose-document-raw.mjs /path/to/photo.NEF
node tests/compose-document-raw.mjs /path/to/photo.RAF --linear
```

The RAW tests are optional and require your own local fixture. They use disposable browser profiles and remove their temporary project copies. The project test also exercises a two-tab conflict and restores a downloaded copy.

### Local observations

On one desktop run in Chrome 159 and WebKit 26, a synthetic 6,000 × 4,000 JPEG, one duplicate and 30 separately saved opacity edits produced 32 document commits and a single image write. Neither browser decoded another image after the initial preparation. A shared 2,560 × 1,707 proxy held about 16.7 MiB of RGBA pixels. The portable file added 1,106 bytes to the JPEG.

A separate test added 32 independent photo assets from eight bundled samples and one mask. The final cached preview area fell from 62.50 MP to 25.30 MP after rebalancing. It peaked at 35.50 MP during incremental additions and returned to 25.30 MP on reopen. A one-pixel line in a 2,048 px mask survived four brush strokes with a 1,080 px preview. These counts describe cached pixels only. Decoding, compositing, browser overhead and GPU memory are additional.

A Nikon D810 NEF at 7,380 × 4,928 and ISO 6400 completed the Develop project, layer archive, undo and reload checks in both browsers. The older 8-bit workflow used about 134 MiB locally. With a Display P3 16-bit rendering, the same test in Chrome used 257 MiB and the layer archive was 219.6 MB. The test reopens the project, checks the editable title, undoes the restore, reloads the editor and verifies the previous title. The measurement includes the original RAW and the saved composition. Performance, storage estimates and available export sizes vary by browser and device. See [rendering and export](compose-render.md).

In the earlier 8-bit workflow, the [Fujifilm X-T4 reference file](fuji-pressure.md) produced a 6,246 × 4,170 canvas. One local run from a restored RAW project to a visible canvas took 2.91 s in Chrome 159 and 3.35 s in WebKit 26. Timing begins at the Compose button, after opening the Develop project. This measures the workspace transition, including the full-resolution PNG snapshot. It excludes the initial RAF import. After adding text, browser storage estimates stayed at 71 MiB and 66 MiB respectively through archive import, undo and reload.

## Progressive RAW checks

Button press to a visible, sampled frame on an Apple M4 Pro after restoring a Develop project. Each trial added a title immediately, waited for autosave, verified the PNG16 master in the archive, restored it, undid that restore and reopened the document. The previous workflow waited for the entire snapshot before enabling edits.

| Camera | Browser | Earlier entry | First sampled frame | First complete save with text |
| --- | --- | ---: | ---: | ---: |
| Fujifilm X-H1, 24 MP | Chrome 159 | 6.65 s | 122 ms | 5.77 s |
| Nikon D810, 36 MP | WebKit 26 | 11.05 s | 101 ms | 9.48 s |

The 95th percentile frame interval during the first save was 17 ms and 18 ms respectively. Reopening those saved compositions took 0.93 s and 1.45 s. A stored document uses its saved layers even if the Develop settings have changed. Large linked previews decode in a worker. Runtime depends on hardware, edits, available storage and the browser. The timings exclude importing the original camera data.

Run `node tests/compose-document-raw.mjs path/to/file.RAF --linear` with the local server and Playwright available. Set `QA_ENGINE=webkit` for WebKit. Add `--cancel` to exercise the early return to Develop, then reopen. The synthetic `node tests/compose-png-background.mjs` check compares PNG bytes and resized P3 pixels with the main-thread path.

## Earlier high-precision RAW checks

The Nikon D810 and Fujifilm X-H1 [concert photographs](portrait-raw.md) passed the layer archive, undo and reload sequence in Chrome 159 and WebKit 26 on an Apple M4 Pro. The following baseline predates progressive opening and used the local production build for the extra linear export check. These are individual timings. Opening Compose starts after the RAW project has opened in Develop. It includes rendering and encoding the first full-size P3 layer, so it measures a different operation from [RAF decoding](fuji.md).

| Operation | Chrome | WebKit |
| --- | ---: | ---: |
| D810, 7,380 × 4,928, first entry into Compose | 7.97 s | 11.05 s |
| D810, stored photo and edited composition | 257 MiB | 262 MiB |
| X-H1, 4,028 × 6,032, first entry into Compose | 6.71 s | 9.67 s |
| X-H1, separate full-size PNG16 export with text after reloading | 6.26 s | 8.61 s |

Use the optional `--linear` flag on a photograph with a broad red-channel range. It saves the full PNG, independently inflates it, verifies the embedded P3 profile and inspects the first, middle and final rows. The X-H1 produced 4,447 distinct red codes in Chrome and 4,444 in WebKit. The [controlled ramp](compose-deep.md) tests all 65,536 levels independently.
