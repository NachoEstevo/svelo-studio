# Library recovery

When storage runs out, keep the tab open. Click the amber warning on the photo. With several affected photos it opens the **Unsaved** library filter. Choose a photo, open **Projects** from the filename menu and save a portable project. A sidecar is enough if you have the exact original and any linked DCP profiles.

- **Temporary photo** means the original and edits are available only in this tab.
- **Unsaved edits** means the latest changes could not be committed. The last successful revision stays in the library.
- **Changed in another tab** means another window saved or removed the photo first. Keep this edit by saving a separate project before reloading. A source already open in the editor remains available for that download. A source removed elsewhere before it was opened may require the original file.

After freeing storage, try **Projects → Retry saving to library**. This saves the current edit or adds the temporary photo with its original and thumbnail. The warning clears for that photo when the transaction completes. If the browser has no working IndexedDB connection, save a project and keep the original. Browser storage and local recovery points can disappear when the site data is cleared. Neither replaces an external backup.

## Browser storage

Open **Projects → Browser storage** to check how the browser treats this site. On **Best effort**, the browser may remove local data when the device runs low on space. Choose **Request persistent storage** to reduce that risk. Svelo checks the current setting each time you open Projects and requests permission only when you press the button. Your browser may decide automatically. [How browsers handle storage requests](https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist)

- **Persistent** means the browser reports persistent storage for this site. This still allows you to clear site data. Keep a separate project backup and any linked DCP profiles.
- **Not granted** means the browser declined. **Request failed** means the request could not be confirmed. Check the browser’s site settings before trying again.
- **Unknown** or **Unavailable** means Svelo cannot verify or request persistence here. The browser library may still work. **Library unavailable** means this tab cannot save changes to IndexedDB.

Used and available space are browser estimates for the site, including cached files. The available amount is the estimated quota minus usage. Actual writes can fail sooner. A persistence grant does not reserve space or save pending edits. Follow the amber warning if one appears. [How browser estimates work](https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/estimate)

Stick to the same browser profile and site address. A preview deployment, a custom domain and a local server have separate libraries. Save a project before switching and open it on the new site. Private browsing can discard data when the session ends. [Storage quotas and eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)

## Closing or reloading

If your browser asks whether to leave after an edit, choose **Stay**. Svelo requests this warning while it saves edits, Undo, Redo or ratings, and while any photo has unsaved changes. Once every write finishes successfully, you can reload normally. Opening an untouched sample or regenerating a thumbnail alone never requests the warning.

If the amber warning remains, retry the save or download a project before leaving. A download gives you a separate backup. The browser library can still have unsaved changes. Browsers decide whether to show a confirmation and can skip it, especially before you interact with the page. A crash or forced shutdown can still interrupt the latest edit. [HTML Standard on unload prompts](https://html.spec.whatwg.org/multipage/browsing-the-web.html#steps-to-fire-beforeunload)

## How the library handles interrupted writes

Each edit checks the photo’s existence and a separate per-photo revision token in the same IndexedDB transaction as the write. The first write in an older library creates the token. A stale window cannot recreate metadata for a removed photo. Existing projects and the database version are unchanged.

The editor changes the visible library after a removal commits. An aborted removal retains the thumbnail, original, selection and recovery point. Restoring a single project adds the photo, original, thumbnail, profiles, LUTs and revision token together. A failed recovery replacement keeps the previous point. A change interrupted before acknowledgement can leave the prior revision instead of the new one. These checks do not guarantee recovery from hardware damage or site-data eviction.

A [referenced shoot](shoot.md) publishes all copies in one transaction. On browsers with Web Locks, it stages original files individually. Reopening checks the stored original keys and skips active writers in other tabs. Svelo removes abandoned copies only after checking that no photo or shared reference still owns them.

If another tab removes a LUT while you are editing, Svelo protects the table used by your photo. Deleting a LUT checks the saved history of every photo, including undo and redo. A table still in use moves to **Archived LUTs**. If deletion finished first, a subsequent edit using the table still open in this tab saves an archived copy with that revision. Failed or conflicting edits roll both changes back. Reopen **LUTs → Archived LUTs** to restore a table to the active list.

## Reproduce

Run `node --test tests/storage.test.js` to check permission results and quota calculations. With a local server running and Playwright installed separately, run `node tests/storage-persistence.mjs` to exercise the [Projects panel](../tests/storage-persistence.mjs) in disposable Chrome and WebKit contexts. It simulates browser decisions and checks that opening the dialog or triggering a scripted click never requests permission.

With the studio running and a separate Playwright installation, run `node tests/storage-leave.mjs`. Set `PLAYWRIGHT` to the module path if necessary. This [reload check](../tests/storage-leave.mjs) uses disposable Chrome and WebKit contexts. It delays IndexedDB transactions, cancels a real reload prompt after Undo, checks overlapping saves, injects a quota error and verifies that the retried edit survives a normal reload. It also checks that a pending thumbnail or fresh sample leaves navigation uninterrupted.

The following browser checks use randomly named test databases and request deletion on completion. Run them from the local Svelo server in a disposable browser context.

- [Storage and multi-tab tests](../tests/storage.html) inject an original read failure, an IndexedDB quota error and explicit transaction aborts. They check separate connections, rapid edits, retry, active-photo rescue, DCP and LUT restoration, deletion and recovery rollback.
- [LUT persistence](../tests/storage-luts.html?stress) uses two independent page contexts to check both write orders, simultaneous writes, redo, quota failure, retry, stale revisions and reusing a local LUT in a project or shoot. It reopens the library and saves another portable project to verify each restored dependency.
- [Interrupted writers](../tests/storage-interrupt.html) destroy a same-origin frame during an edit, recovery write, project restore, deletion or shoot import. Each operation is interrupted during preparation, after submitting the transaction and after acknowledgement. A new connection checks the complete old or new state, media keys and dependencies. This exercises abrupt document teardown. It does not simulate a power failure.
- [Scale test](../tests/storage-scale.html?stress) imports the eight bundled full-size JPEGs 16 times, applies separate edits and ratings, saves 16 recovery points and reopens every record. The [long mask test](../tests/mask-history.html) covers 80 brush edits on a single photo.

In isolated Chrome 159 and WebKit 26 contexts, all 28 storage checks and all 15 interrupted writes per browser passed. Every acknowledged operation was present after reopening. Some unacknowledged writes rolled back, including one WebKit project restore interrupted just after submission.

| Browser | 128 imports plus edits and checkpoints | Library reopen |
| --- | ---: | ---: |
| Chrome 159 | 6,451 ms | 29 ms |
| WebKit 26 | 5,845 ms | 4 ms |

The run used 98.1 MiB of JPEG files. Reopen time measures the library and thumbnail records before full-resolution decoding. Chrome heap samples every 100 ms peaked at 2.9 MiB of used JavaScript heap and 27.3 MiB of backing storage. These are sampled figures for this test page. They exclude decoder, GPU, database, browser-process and operating-system memory. The WebKit run checked functionality without a heap measurement.

The LUT test timed five groups of 80 acknowledged saves per photo after warm-up. Each photo had seven history steps. Median time per write was 0.159 ms without a LUT and 0.163 ms with a 65³ Display P3 LUT in Chrome 159. WebKit 26 recorded 0.225 ms in both cases. A normal save checks only the keys of referenced tables. The full history scan runs only for a requested deletion.

An additional Chrome UI check set an isolated test origin’s storage quota to 4 MiB. A JPEG with 5 MiB of trailing random test bytes stayed temporary while a smaller JPEG persisted. The temporary photo could be saved as a project. Raising the test quota to 64 MiB and retrying preserved the original and rating exactly once after reload. WebKit exercised the same flow using a simulated write failure. These tests used disposable contexts with no access to an existing browser profile.
