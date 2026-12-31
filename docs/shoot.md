# Save and reopen a shoot

A `.svelo-shoot` file holds the selected photos’ edits and links to the originals by their contents. It works locally. Save the originals and any external `.dcp` profiles with it. For one image that needs to travel inside a file, use [Save project](project.md).

## Move a selection

1. Press **B** or follow the **library** link in **Projects**. Select two or more photos. **Save shoot** appears beside the photo count.
2. Check the count, including hidden selections. Visible photos follow the library sort order. Hidden photos follow in selection order. Choose **Save shoot**, name the file and save it.
3. Open **Projects → Open project, sidecar or shoot** on the destination device. You can also drop the shoot file onto the editor or choose it in **Import**.
4. Review the list. **Library** means Svelo found a local original with matching bytes. For missing files, use **Choose files** or **Choose folder** where supported. You can select several folders in succession. **Matched** marks each verified file.
5. Once every source and required profile is available, click **Open copies**. The first copy opens in the editor. Other photos appear in the library and their edited thumbnails refresh as you open them.

Renamed originals work. Recompression and metadata changes alter the bytes. When filenames repeat, the first eight digits of the file fingerprint help distinguish the originals. If any file changes during import, select the exact file again. To stop during preparation, choose **Stop**. The final library transaction runs to completion.

## What travels

The shoot keeps filenames, dimensions, ratings, processing modes and each photo’s current history position, including undo and redo. The edits include brush strokes, pressure, linked masks, Point Color samples, patch paths and replacement skies. Custom sky images and mask bitmaps can be embedded in the history. Review the shoot before sharing it.

The file stores each unique LUT sample block once. LUTs retain their color space and input domain. A matching table in the destination library can be reused. A name collision with different values, primaries or domain creates a separate entry. A legacy LUT with no declared color space keeps its original behavior.

Photos that use the same source can have separate ratings and edits. Svelo stores their original bytes once within that import and keeps the source until the last copy is removed. Reopening a shoot creates another group of independent copies. Existing local photos remain intact.

Each source and external camera profile is verified by SHA-256. An embedded camera profile lives in its original DNG. External DCPs used anywhere in the history can require relinking. Applied presets are preserved through their settings. The preset catalog, local recovery points, export queue and display preferences stay on the device. Save another shoot after further edits.

## Storage and compatibility

The indexed container stores ordered [sidecars](project.md) and their shared LUT blocks. Each row uses the same project reader and renderer migrations as a single file. Checks on the index, sidecar manifests, LUTs and source bytes detect damage and accidental mismatches. They do not establish authorship.

A shoot can contain up to 2,048 photos, 96 MiB of combined sidecar headers and manifests, a 4 MiB index and 256 MiB in total. Individual project manifests retain the 64 MiB limit. Original photos live outside those limits. The destination needs enough local storage for originals, thumbnails, history, profiles and LUTs. RAW files require an available decoder for the saved process.

With Web Locks, the importer stages one distinct original at a time. Svelo publishes the complete selection with its dependencies in one IndexedDB transaction. Failed or cancelled imports discard the staged bytes. After an interrupted tab, the next library open also checks for abandoned originals while protecting active imports in other tabs. See [Library recovery](library-recovery.md).

Browsers without Web Locks use one in-memory transaction and accept up to 128 MiB of distinct originals per shoot. Split larger selections before moving them to those browsers. A working IndexedDB connection is required to open a shoot. Keep the source files and the downloaded shoot outside browser storage.

## Reproduce the checks

- Run `node --test tests/shoot.test.js tests/project.test.js` for mixed renderer versions 1–22, invalid versions, alias conflicts, file verification and cancellation.
- Open [shoot transactions](../tests/shoot.html) in a disposable browser context. It exercises a legacy JPEG edit, a linked sky and brush, a Display P3 PNG16 with distinct low bits and a DNG with an external DCP used only in redo. It checks cancellation, publication rollback, retry, a second active writer and removal of each shared copy.
- [Interrupted writes](../tests/storage-interrupt.html) removes a test frame during staging, transaction submission and after acknowledgement, then reopens a separate connection.
- [Shoot scale](../tests/shoot-scale.html?stress) uses the eight bundled JPEGs with unique trailing bytes to produce 128 distinct originals totaling 98.1 MiB. Each photo has its own edit and rating. The common LUT is a 33³ Display P3 table. The shoot file was 784,555 bytes. Every original and edit reopened in both browsers.

| Browser | Save shoot | Read and match | Restore |
| --- | ---: | ---: | ---: |
| Chrome 159 | 320 ms | 102 ms | 6,544 ms |
| WebKit 26 | 641 ms | 129 ms | 5,827 ms |

These are individual local runs. Chrome samples every 30 ms showed a peak of 4.3 MiB in JavaScript backing storage after releasing temporary file buffers, down from 89.4 MiB on the same fixture. This measurement excludes GPU, decoder, browser process, database and operating system memory. The WebKit run verified behavior and elapsed time only.

A separate 128-photo test with one 65³ LUT measured reading the shoot file alone. Reusing a verified block within that file reduced median read time from 873 to 53 ms in Chrome and from 1,558 to 67 ms in WebKit over three runs after warm-up. The reader still verifies every distinct block and compares the size and digest of every reference. Try the [65³ variant](../tests/shoot-scale.html?stress&table=65) with the bundled JPEGs.

A separate UI check saved five photos from four unique originals, including two PNG16 edits from one source. It exercised folder matching, a renamed file, a mismatch and a failed restore with a 4 MiB Chrome test quota. Retrying after raising the isolated quota to 64 MiB restored all five copies and their ratings. WebKit exercised the same sequence with a simulated write failure.
