# Local ZIP delivery

Open the photo library with **B**, select photos and choose **Export**. Check the names and format, then start the queue. For high-precision delivery see [16-bit PNG and TIFF](raster.md).

- **Save** downloads one ready photo. **Download ZIP** includes the ready photos in the current part.
- **Cancel** stops the current job and keeps completed entries. **Resume** continues with unfinished photos. **Retry failed** skips successful rows. Keep the dialog open to retain the queue.
- If a part reaches the storage limit, download it and wait for the browser to finish saving. Choose **Next ZIP** to release that part and continue with the remaining photos. Each part is a complete ZIP that opens independently. Keep all parts.
- Closing the dialog or reloading the page ends the session. An interrupted download does not modify the original photos or edits. Keep the dialog open until downloads finish.

## Storage and limits

Svelo processes one source at a time. When [origin-private file storage](https://fs.spec.whatwg.org/) is writable, a worker copies each encoded result in 1 MiB blocks while computing its CRC. It waits for each write and patches the local header before making the photo available. A photo larger than 128 MiB uses multiple temporary files. The output joins those file references with a small directory. There is no archive-sized JavaScript byte array or second copy of all the images for a retry.

The browser controls whether temporary storage is backed by disk or memory and can reject writes even when the reported quota looks sufficient. Svelo reserves 64 MiB against the browser estimate and stops the part when an actual write is refused. The dialog removes temporary files after use, allowing a short grace period for downloads. On browsers supporting Web Locks, a later batch can also remove abandoned cache directories after a day.

If the storage check fails, including in some private windows, the queue shows a **256 MiB per ZIP** fallback limit. The limit includes ZIP headers and directory entries. It does not cap decoded image memory, the individual encoder, browser download buffers or the GPU. A single photo larger than the fallback limit can be exported individually or at a smaller long edge.

The archive uses UTF-8 filenames and stores image payloads without another compression pass. Svelo writes ZIP64 directory offsets where needed. A part supports up to 65,534 photos. Each individual entry must be smaller than 4 GiB. Large files require a ZIP64-aware reader. The [PKWARE ZIP specification](https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT) describes the records.

## Verification

Run `node --test tests/batch-archive.test.js tests/project.test.js tests/refine.test.js` and open [the browser checks](../tests/batch-stream.html) from the running studio. They cover backpressure, cancellation while packing, partial ZIPs, render failures, retries, file slices, CRCs, Unicode names, directory offsets and the bounded fallback.

Local stress checks on this Mac used synthetic data and temporary browser profiles. Timings cover preparation through archive assembly, excluding the download. These checks measure queue behavior and file integrity. They are not total-process memory benchmarks.

| Run | Result |
| --- | --- |
| Chrome 159, eight 4,032 × 3,024 TIFFs | 585,264,198 bytes in one local ZIP in 4.19 seconds |
| WebKit 26 private window, same eight TIFFs | Three complete ZIPs of 3, 3 and 2 images. Eight renders. At most 209.3 MiB of finished image blobs in a part. |
| Chrome 159 persistent test profile, 33 synthetic 128 MiB entries | 4,429,188,566-byte ZIP64 in 13.98 seconds. Final entry offset 4,294,968,704. |
| Chrome 159 private window, same 33 entries | Actual storage quota triggered three independent ZIPs of 11 entries on this run. |

Python's ZIP reader verified every downloaded CRC. Independent TIFF inspection checked 16-bit data, Display P3 profiles, dimensions, 360 ppi and sample values in the unedited ramps. An additional UI test forced a small fallback limit and checked that **Next ZIP** delivered each file once in Chrome and WebKit.
