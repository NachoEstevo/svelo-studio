# Use Svelo offline

Open [Svelo](https://svelo.nachoestevo.com/) while connected, in the browser profile you plan to use. A local development server on `localhost` or `127.0.0.1` also works. Offline editing needs a secure context and permission to store site data.

1. Open **Studio settings → Offline editing → Save offline**. Allow about 50 MB for the editor, plus space for your photos.
2. Keep the window open until **Ready offline** appears. You can keep editing during the download.
3. Before leaving a connection, save your work, disconnect and reopen the same address. Try a local RAW file, make a sky mask and export a photo.

The package includes the RAW decoders, color engine, mask models, replacement skies, sample photos and editable examples. The online guide, portrait comparison page and external links need a connection. Download any originals and camera profiles from cloud storage before going offline.

## Install the app

Installation is optional. In **Studio settings**, select **Install Svelo** if offered and accept the browser prompt. You can also install from your browser.

- In [Chrome on desktop](https://support.google.com/chrome/answer/9658361?hl=en-001), open the browser menu and choose **Cast, save, and share → Install page as app**.
- In [Safari on Mac](https://support.apple.com/en-my/104996), choose **Share → Add to Dock**.
- In [Safari on iPhone](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/27/ios/27), choose **Share → Add to Home Screen** and enable **Open as Web App** if offered.

Launch the installed app while connected. Svelo tries to save the editor when the browser reports installation or when the app first opens in its own window. Confirm **Ready offline** in that window. Some browsers give installed apps separate storage. If your library looks empty, reopen the original browser tab or profile and follow the transfer steps below.

## Protect your edits when changing addresses

A local server, a Vercel preview and the public domain each have a separate [browser storage area](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria). Even a different local port changes the origin. Keep the old address accessible until you verify your work in the new one.

1. At the old address, click the filename and choose **Projects → Save project**. The [project](project.md) includes the original, edits, history and referenced LUTs. Keep any external DCP files beside it.
2. For several photos, press **B**, select them and choose **Save shoot**. Keep the exact originals and external DCP files with the [shoot](shoot.md).
3. At the new address, choose **Projects → Open project, sidecar or shoot**. Relink files when prompted and open copies. Check the photos and their edit history, then save the editor offline again.

The offline cache stores public app files. Your imported originals, edits and local recovery points live separately in the browser library. Clearing site data can erase both. In **Projects → Browser storage**, check the space estimate and request persistent storage where available. Keep current backups outside the browser, even if it grants persistence. For an unsaved edit, keep the tab open and follow [Library recovery](library-recovery.md).

## Downloads and updates

If you see **Incomplete**, reconnect, check free space and choose **Try again**. Svelo can restore missing files. If the browser removed the entire package, choose **Save offline** again.

Svelo checks file sizes and SHA-256 digests before accepting a release. An update can temporarily use space for two versions. It reuses verified files and keeps the working release if the download fails. When an update is ready, finish editing and close all Svelo tabs and app windows. Reopen Svelo to use the new version. The [service worker](https://web.dev/articles/service-worker-lifecycle) waits for open sessions to finish.

## Run the checks

From the repository root, run the Node tests. The browser checks need Playwright, Chrome and WebKit installed separately. Set `PLAYWRIGHT` to the module path if needed. Each run starts and stops an isolated local server.

```sh
node --test tests/offline.test.js
node tests/offline.mjs
```

To test the worker in the [deployment build](deployment.md), generate `dist/` first.

```sh
npm run build:site
node tests/offline.mjs --dist
```

The browser checks cut the server connection, reopen the editor, decode a synthetic DNG, run a sky mask and check the examples and offline message. They also test a corrupt model, cache repair, update failure and activation after closing the editor. Verify the operating system’s installation prompt separately on the intended device.
