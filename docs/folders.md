# Local folders

On the welcome screen, choose **Open folder**. Inside the editor, choose **Open folder** in the filename menu or press **B** to open **Photo library**. On small screens, look for the folder icon beside **Import**. If **Save shoot** is showing, clear the selection first.

The folder name appears beside the filmstrip. Click it or press **B** to switch albums. **My photos** includes your other imports. Importing personal photos hides the samples. You can still choose **Samples** in the library or **Show samples** in the filename menu.

## Import and rescan

1. Choose a folder. Svelo looks through its subfolders, ignores dotfiles and skips empty or unsupported files. **Select files** lets you review individual photos instead.
2. Review the new photos and their combined size. Use the checkboxes to narrow the selection. **Select all** covers every page. Choose **Cancel** to leave the library unchanged.
3. Click **Import**. The first successful photo opens in the editor. The remaining files go through the same import process as a normal multi-file selection. **Stop** finishes the current photo and keeps earlier imports.
4. To check for new photos later, go back to **Open folder** and choose **Rescan**. If the browser only offers a one-time folder selection, pick the same folder again.

This is a manual check. Svelo leaves the files on disk untouched and keeps local copies in your browser library. Removing an original from the folder leaves the library copy intact. The album remembers its display name and local photo IDs when browser storage is available. If the files already exist, **Open album** reuses the photos and their edits. Imported photos use local space for originals, thumbnails and edits. If a warning appears, follow [Library recovery](library-recovery.md) and save a separate [project](project.md).

## Permissions and privacy

- The native folder picker needs a secure context and browser support. Svelo requests read access when you choose a folder or press **Rescan**. It keeps one folder handle in memory in this tab. Choosing a different source, pressing **Forget** or reloading clears the handle. Browser permissions can be managed separately in site settings. [Folder picker](https://developer.mozilla.org/en-US/docs/Web/API/Window/showDirectoryPicker) · [Permission requests](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemHandle/requestPermission)
- The [directory input](https://developer.mozilla.org/en-US/docs/Web/API/HTMLInputElement/webkitdirectory) supplies a single selection with relative paths. Svelo uses those paths during review and stores only the imported filenames with the library copies. Where neither folder picker is available, use **Select files**.
- Folder scanning and duplicate checks run locally. Svelo never uploads the selected files. The browser can show its standard upload confirmation for directory selection.

## Duplicate checks

Svelo checks the current tab’s library and the selection before importing. It compares possible matches by size and SHA-256 fingerprints of consecutive 8 MiB blocks. A renamed copy can match. Two files with the same name and size can both be imported if their bytes differ. A metadata change can therefore make a file appear new. Older library entries that lack a saved size are checked by filename first, so renaming one can bypass detection.

The list keeps the first new copy in path order. Existing library edits and ratings stay as they are. Unreadable files or subfolders are counted separately. If Web Crypto or a matching library original is unavailable, Svelo warns you to review the selection. To make an intentional extra copy, use regular **Import**.

## Import checks

Run `node --test tests/folders.test.js` for file filtering, nested folders, duplicate detection, unreadable entries and cancellation. With the local server running and Playwright installed separately, run `node tests/folders.mjs`. It uses disposable browser contexts, a simulated system picker backed by an origin-private directory in Chrome and in-memory files in WebKit, and a temporary directory for the Chrome directory input. A real operating-system permission prompt still needs a manual check.

## Export to a folder

In **Export photo** or **Library → Export**, change **Destination** to **Choose folder…** on supported browsers. Select the output directory when prompted. This asks for separate write permission. The picker does not reuse your import permission. Downloads and ZIP files remain available on every browser.

Svelo adds a number when a name already exists. A batch writes one photo at a time. If you stop, completed files remain on disk. **Resume** or **Retry failed** skips completed files while the dialog stays open. Keep a separate destination for exports so the next import scan skips them. Avoid other apps writing to the same names during an export. An interrupted write can leave an empty file.

Run `node tests/folder-export.mjs` with the server running and Playwright available to exercise the destination picker substitute, cancel, single and batch saves, filename collisions and output decoding in Chrome.
