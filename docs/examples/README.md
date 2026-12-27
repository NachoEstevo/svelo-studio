# Five editable photos

Start the studio with `npm start` and open the [comparison](http://127.0.0.1:4173/docs/examples/index.html). Use the arrow keys to move between photos or focus the divider to move it with the same keys. Switch between detail and the whole frame. **Download project** includes the original, settings and history. **Edit in Svelo** opens the usual project review. Only **Open copy** adds a photo to the library.

| Example | Try this in the editor |
| --- | --- |
| [Tokyo](http://127.0.0.1:4173/?example=patch) | Press **Q** and toggle one cable at a time. |
| [Fitz Roy](http://127.0.0.1:4173/?example=sky) | Press **M**, move the clouds and adjust the light on the ridge. |
| [Torres del Paine](http://127.0.0.1:4173/?example=subject) | Press **D** to recolor the jacket and **O** to check the selection. |
| [Bow Lake](http://127.0.0.1:4173/?example=water) | Press **M** and drag the linear gradient across the reflection. |
| [Daylight](http://127.0.0.1:4173/?example=skin) | Press **D** to compare skin hue, chroma and lightness at 100%. |

The [recipes](../../lib/examples/recipes.js) run inside the browser using Svelo's renderer and selection models. [Photo credits](../../assets/photos/sources.md) and [sky sources](../sky.md) cover the bundled originals.

With the server running and a separate Playwright installation, run `node tests/examples.mjs`. Set `PLAYWRIGHT` to the module path if needed. The check opens each example from both the link and the downloaded file, reloads the library, exports a full-size sRGB PNG and compares the decoded pixels with the gallery in the same browser. It runs in isolated Chrome and WebKit contexts.
