# Library recovery

When storage runs out, keep the tab open. Click the amber warning on the photo. With several affected photos it opens the **Unsaved** library filter. Choose a photo, open **Projects** from the filename menu and save a portable project. A sidecar is enough if you have the exact original and any linked DCP profiles.

- **Temporary photo** means the original and edits are available only in this tab.
- **Unsaved edits** means the latest changes could not be committed. The last successful revision stays in the library.
- **Changed in another tab** means another window saved or removed the photo first. Keep this edit by saving a separate project before reloading. A source already open in the editor remains available for that download. A source removed elsewhere before it was opened may require the original file.

After freeing storage, try **Projects → Retry saving to library**. This saves the current edit or adds the temporary photo with its original and thumbnail. The warning clears for that photo when the transaction completes. If the browser has no working IndexedDB connection, save a project and keep the original. Browser storage and local recovery points can disappear when the site data is cleared. Neither replaces an external backup.

## What is protected

Each edit checks the photo’s existence and a separate per-photo revision token in the same IndexedDB transaction as the write. The first write in an older library creates the token. A stale window cannot recreate metadata for a removed photo. Existing projects and the database version are unchanged.

The editor changes the visible library after a removal commits. An aborted removal retains the thumbnail, original, selection and recovery point. Restoring a single project adds the photo, original, thumbnail, profiles, LUTs and revision token together. A failed recovery replacement keeps the previous point. A change interrupted before acknowledgement can leave the prior revision instead of the new one. These checks do not guarantee recovery from hardware damage or site-data eviction.

A [referenced shoot](shoot.md) publishes all copies in one transaction. On browsers with Web Locks, it stages original files individually. Reopening checks the stored original keys and skips active writers in other tabs. Svelo removes abandoned copies only after checking that no photo or shared reference still owns them.

## Reproduce

The following browser checks use randomly named test databases and request deletion on completion. Run them from the local Svelo server in a disposable browser context.

- [Storage and multi-tab tests](../tests/storage.html) inject an original read failure, an IndexedDB quota error and explicit transaction aborts. They check separate connections, rapid edits, retry, active-photo rescue, DCP and LUT restoration, deletion and recovery rollback.
- [Interrupted writers](../tests/storage-interrupt.html) destroy a same-origin frame during an edit, recovery write, project restore, deletion or shoot import. Each operation is interrupted during preparation, after submitting the transaction and after acknowledgement. A new connection checks the complete old or new state, media keys and dependencies. This exercises abrupt document teardown. It does not simulate a power failure.
- [Scale test](../tests/storage-scale.html?stress) imports the eight bundled full-size JPEGs 16 times, applies separate edits and ratings, saves 16 recovery points and reopens every record. The [long mask test](../tests/mask-history.html) covers 80 brush edits on a single photo.

In isolated Chrome 159 and WebKit 26 contexts, all 28 storage checks and all 15 interrupted writes per browser passed. Every acknowledged operation was present after reopening. Some unacknowledged writes rolled back, including one WebKit project restore interrupted just after submission.

| Browser | 128 imports plus edits and checkpoints | Library reopen |
| --- | ---: | ---: |
| Chrome 159 | 6,451 ms | 29 ms |
| WebKit 26 | 5,845 ms | 4 ms |

The run used 98.1 MiB of JPEG files. Reopen time measures the library and thumbnail records before full-resolution decoding. Chrome heap samples every 100 ms peaked at 2.9 MiB of used JavaScript heap and 27.3 MiB of backing storage. These are sampled figures for this test page. They exclude decoder, GPU, database, browser-process and operating-system memory. The WebKit run checked functionality without a heap measurement.

An additional Chrome UI check set an isolated test origin’s storage quota to 4 MiB. A JPEG with 5 MiB of trailing random test bytes stayed temporary while a smaller JPEG persisted. The temporary photo could be saved as a project. Raising the test quota to 64 MiB and retrying preserved the original and rating exactly once after reload. WebKit exercised the same flow using a simulated write failure. These tests used disposable contexts with no access to an existing browser profile.
