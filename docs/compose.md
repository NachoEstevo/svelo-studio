# Compose in Svelo

[Open the Fitz Roy example](https://svelo.nachoestevo.com/?example=compose) · [Read the illustrated guide](https://svelo.nachoestevo.com/guide/compose/)

Choose **Open a copy in Compose**. Svelo renders the sample photo and estimates the sky on the device. The top layer covers part of the title with the peaks. Choose the middle layer, change the words and drag them in front of a different part of the sky.

## Work from a photo

1. Develop a photo and set its crop. Press **Shift C**. The first visit uses a full-size rendering of your edit. Returning to Develop keeps the RAW, its settings and its history.
2. Choose **Layers → +** to place a second photo, add editable type, paint or add a color fill. Change the order by dragging a layer or using the arrows. Choose **Properties** on a phone to access the selected layer’s controls.
3. Choose **Move** to position artwork. Drag a corner to resize around the center. Drag the round handle to rotate. Hold Shift for 15° steps or to constrain movement to one axis. Hold Alt to ignore the snap guides.
4. Use the eyedropper beside a color swatch to sample the visible composite. Try a shadow with a color sampled from the dark side of a mountain.
5. Place an adjustment layer above the photos. Move the title above that adjustment if its color should stay unchanged.

## Retouch a photo

Select an unlocked photo and choose **Retouch** in the left toolbar, right-click the layer and choose **Retouch photo**, or press **Q**. If a title or another layer is selected, use **Choose a photo** in the Retouch panel.

- **Patch** samples nearby pixels. Tap a spot or brush over a scratch. For a hanging wire, choose **Wire preset** and drag a straight line between the ends of one span. On release, Blood can follow the bend and narrow the initial 8 px brush. Changing **Width** keeps your chosen size. Local snapping still works from 2 to 16 px. Use **Brush** for a sharp turn.
- **Heal** copies texture and matches local color. Brush directly for a nearby sample, or choose **Set source** and tap clean texture first. Adjust **Match color** in **Brush settings** before painting.
- **Clone** copies texture with its original color. Click a source first and then paint. In Heal or Clone, Alt/Option-click sets a new source. The crosshair marks the starting sample for each new stroke.
- **[Remove](#remove-an-object)** lets you mark a small distraction on the full photo, refine the outline and compare Smooth, Texture and Generate before applying.

For a close parallel pair, drag once per wire. In the same Compose session, the preset can check earlier wire layers above the same photo, so a second stroke can pick up a weaker line. Moving or hiding an overlay, editing the source or reopening the project discards that positioning hint. The rendered repair stays on its own layer. For automatic detection across the whole photo, use **Develop → Retouch → Patch → Find wires**.

Each stroke samples the selected photo and adds an independent PNG16 layer above it. The photo stays selected for the next stroke. Use a layer’s eye to compare, or undo to redraw it. Group repairs with their photo before moving or resizing them together. Check alignment after updating a linked photo. There is a 64-layer limit for the composition.

Use a visible JPEG, WebP or PNG photo at 100% opacity with Normal blend, no blur, no layer mask and no clipping pair. Retouch works on opaque pixels. Patch, Heal and Clone need WebGL 2 in a worker with floating-point color support. A Develop photo uses its full-resolution render, even when Compose opens on a RAW preview. The worker processes small tiles, keeps one decoded photo for up to 20 seconds between strokes and releases it when switching tools or layers.

## Remove an object

[Try the person on the road in **Misty Forest**](https://svelo.nachoestevo.com/?example=remove). The example opens with a generated preview. For your own photo, choose **Develop → Retouch → Remove in Compose** or search for **Remove** with Cmd/Ctrl K. If the photo already has a composition, check which layer is selected. In Compose you can also use **Retouch → Remove** or right-click a photo layer and choose **Remove object**.

**For a small object**, choose [Quick brush](reconstruct/brush.md) or search for it with Cmd/Ctrl K. Make the brush slightly wider than the object with **[** or **]**, or Alt/Option + scroll. Tap once or brush through its center, covering both edges. The preview starts when you release. Use **Refine selection** to add a missed shadow or protect another object. **Apply** adds a repair layer and keeps Quick brush ready for the next mark.

**For a larger object or a person**, use **Object**.

1. Drag a snug box around the person and umbrella. The red area will be replaced. A new box replaces your selection. If the outline misses part of the object, choose **Try another selection** when offered. **Use first selection** restores the previous outline.
2. Choose **Lasso** to add a loop or brush over any missing areas with **Add**. Include shadows. **Erase** protects an area in turquoise, including against the margin and feather. Add or lasso over it to release it. A very large upright selection can trigger a second check for a person. Inspect the outline when this happens. Hold Alt or Option to reverse the brush, and use the same key with the wheel to resize. **Undo** and **Redo** affect this draft while you edit it.
3. **Margin** covers extra pixels outside the red outline. Start at 3 px. Choose **Auto fill** to suggest a method from nearby detail or **Preview** to start with Smooth. Press **C** to switch between **Before** and **After**. Click **100%** to center the repair at document zoom. **Back** restores your previous view. Large documents use a preview, so check the final export for fine detail. Try **Smooth** on a sky or soft gradient, **Texture** on foliage or ocean spray, or **Generate** on a complex background. Under Generate, compare **Natural**, **Detail** and **Soft**. Each is built once on request. Use **Refine selection** to discard previews and change the outline or margin.
4. Choose **Apply** to add a transparent PNG16 repair called **Remove** above the photo. The original stays selected. **Cancel** discards the draft. In the canvas, Enter previews or applies and Escape steps back. Only applied repairs are saved in the composition.

[**Generate**](reconstruct/README.md) uses a local neural model to predict the background from the surrounding photo. On a small repair, **Natural** first checks for [repeating details](reconstruct/patterns.md) in the original pixels. For railings or window grids, leave the same pattern visible on both sides. Generate [checks perspective, spacing and local texture](reconstruct/texture.md) automatically. It can invent detail. Inspect lettering, edges and repeated lines at 100%. Svelo downloads the model when you choose Generate, accept an Auto preview that uses Generate, open the Misty Forest removal example or save the offline package. The photo stays on your device.

Work on one small area at a time, away from photo edges. Each pass samples the selected photo, so overlapping repairs may bring back an earlier detail. If the photo already has a layer mask around the distraction, use [**Heal selection**](compose-selection.md#remove-a-small-object).

## Erase or edit a title

Select a text layer in **Layers**. **Erase** and **Smart Text** sit just under the text box in **Properties**. The **Erase** tool between **Mask** and **Paint** also works on photos and drawings.

Open **Typeface** to choose DM Sans or one of eight [bundled variable fonts](../assets/fonts/compose/sources.md). Try Oswald for a narrow headline, Nunito for rounded letters, Fraunces for a serif title or Dancing Script for a signature. The collection also includes Space Grotesk, Bodoni Moda, Playfair Display and Caveat. All eight support Spanish accents. Adjust **Weight** within the selected family’s range. Svelo loads these faces when selected or when reopening a project that uses them. **System** fonts depend on the device.

Over the canvas, hold **Alt** (**Option** on a Mac) and scroll up to enlarge the brush or down to shrink it. The circle and pixel label show the diameter. This works with **Erase**, **Mask**, **Paint** and **Retouch**. Patch, Heal and Clone measure width in the original layer’s pixels. Remove uses screen pixels for its brush and source pixels for its margin. The same gesture zooms around the pointer with other tools. Use **Cmd/Ctrl + scroll** to zoom while brushing. On a touchscreen, adjust **Size** and pinch to zoom.

Right-click a row in **Layers** or press its **…** button for more actions. Right-clicking the canvas opens actions for the active layer. Use Shift F10 from the keyboard, arrow keys to move and Escape to dismiss.

- **Editable type.** Press **E** or choose **Erase with mask**. Brush over the letters to hide part of the title. Hold Alt or Option to reveal it again. **L** also works for shapes and gradients. A mask follows the text box as you scale, rotate or change the words. The outline and shadow follow the visible letters. Choose **Remove mask** to restore the full title.
- **Linked type.** Choose **Convert to Smart Text**, then **Duplicate linked text** or Cmd/Ctrl J. Edit the words, font, size, spacing, color, outline or shadow once. Each copy keeps its own placement, transform, mask, blend and layer adjustments. A lock prevents direct edits, but a locked copy still displays shared changes. **Make independent** or **Unlink** separates one copy. Save a `.svelo-compose` project to keep the links. [PSD delivery](compose-psd.md) rasterizes type.
- **Paint.** Press **E** on a paint layer to erase strokes. Use **B** when you want to edit a mask on that layer.
- **Lettering inside a photograph.** Select the photo, press **L**, lasso one short section at a time and choose [**Heal selection**](compose-selection.md#remove-a-small-object). The local repair goes on a new layer. For a fine line or a small blemish, press **Q** and use **Patch**.

## Make a cutout or fade two photos together

- [Change the background of a portrait](https://svelo.nachoestevo.com/?example=cutout). Open a copy and click the color swatch. To try your own photo, press **W**, choose **People** and click **Select**. Choose **Add color backdrop**. The color sits on a separate layer below the masked photo. Select the photo again to refine hair or export the person alone.
- Choose a photo layer and press **W**. Click one subject or drag a box around it. Alternatively select a portrait or landscape region. Try **Add** or **Subtract** with a lasso and use **B** to refine an edge. A selection hides pixels outside the mask. **Lift selection** puts the visible subject on a new layer and restores the base.
- Press **L** and choose **Linear gradient** to blend a second exposure into the first. Drag from the visible side toward the transparent side. Choose **Radial gradient** to fade out from the center. A solid color fill with a gradient mask can also darken one side of a photo behind a caption.
- Press **P** to paint on a transparent layer. Hold Alt to erase. Mask brushes change visibility, while a paint layer adds color. Choose **Project → Start over** for a blank canvas at a chosen size.

![Daylight portrait with an editable mask and a sand-colored backdrop on a separate layer](images/compose-cutout.jpg)

Daylight portrait by [Kateryna Hliznitsova](../assets/photos/sources.md). The sample keeps natural stray hairs. Inspect the original background color between the strands when choosing a contrasting fill.

## Fill a word with a photo

[Open an editable example](https://svelo.nachoestevo.com/?example=type) or select a photo and choose **Photo in text**. Start with a short word in a heavy typeface. Select the photo to move it inside the letters, or select the text to edit the word. Choose **Transparent** in the setup dialog on a single image to export the title as a cutout.

To use your own shot in the example, click **Replace photo…** in Properties. Choose a local file or an edited photo from the library. Develop a RAW in the library first. The photo stays clipped to the editable letters. Drag it into position and export **Clipping pair only** to leave the paper out.

![The letters WILD filled with the peaks of Fitz Roy over a paper background](images/compose-type.jpg)

For a custom pair, place a photo above a text or paint layer. Select the photo and choose **Clip to layer below** in the Layers footer. The lower layer provides the silhouette. Dragging either entry in the stack reorders the pair together. Duplicating the pair creates new controls for both layers while sharing the photo bytes. Release the clipping mask before deleting its base. Adjustment layers and nested clipping masks are excluded.

## Save and find your work

Select the foreground layer and choose **Export → Include → Selected layer only** to save a cutout. For letters filled with a photo, choose **Clipping pair only** to leave the paper out. PNG keeps the transparency. The preview updates before you download. **Send to Develop** adds the result to the library as a separate photo.

The layer icon in the filmstrip and **Library → Layers** reopen local compositions. Keep independent backups. Removing a library photo deletes its local composition.

| What to keep | File |
| --- | --- |
| Original camera file and Develop history | `.svelo` |
| Current layers, masks and placed photos, including hidden content | `.svelo-compose` |
| Finished 8-bit sRGB composite | PNG for alpha or JPEG with a chosen background |
| High-precision composite with alpha | [Export PNG 16-bit in sRGB or Display P3](compose-deep.md) |
| High-precision photo before compositing | Export 16-bit PNG or TIFF in Develop |

Compose uses a rendered snapshot. Choose [Update from Develop](compose-document.md#review-a-new-develop-edit) to refresh one linked photo or all its unlocked copies. Use **Project → Add latest edit from Develop** for an independent layer. Session undo ends when you leave Compose. The layer project does not include RAW sensor data, an undo timeline or font files.

[Storage, limits and file structure](compose-document.md) · [Local inference and edge tests](compose-selection.md) · [Rendering and export measurements](compose-render.md)

## Keyboard

| Action | Key |
| --- | --- |
| Switch workspace | Shift C |
| Move, pan, temporary pan | V, H, hold Space |
| Object, color, shape or gradient selection | W, A, L |
| Mask brush, eraser, paint | B, E, P |
| Adjust brush size | Alt/Option + scroll, [ and ] |
| Reverse a brush stroke | Alt/Option + drag |
| Zoom with any tool | Cmd/Ctrl + scroll |
| Sample a color, show the mask overlay | I, O |
| Add text, duplicate layer | T, Cmd/Ctrl J |
| Nudge 1 or 10 pixels | Arrows, Shift + arrows |
| Fit, actual size, focus mode | 0, 1, F |
| Undo, redo | Cmd/Ctrl Z, Cmd/Ctrl Shift Z |
| Open, save, export | Cmd/Ctrl O, S, E |
| Cancel a gesture, show shortcuts | Escape, ? |

## Reproduce the browser checks

Run `npm test` and `npm run build:site`. For interactive checks run `npm start` in one terminal and use the [separate Playwright installation](browser-check/README.md) in another. Run the commands below against the source server. Set `PORT` in both terminals to change the local port.

```sh
node tests/compose-ui.mjs
node tests/compose-wheel.mjs
node tests/develop-wheel.mjs
node tests/compose-type.mjs
node tests/compose-cutout.mjs
node tests/controls.mjs
node tests/compose-project.mjs
node tests/compose-document.mjs --stress
node tests/compose-document-memory.mjs
node tests/compose-document-paint.mjs
node tests/compose-rapid-paint.mjs
node tests/compose-storage.mjs
node tests/compose-cleanup.mjs
node tests/compose-selection.mjs
node tests/compose-selection-people.mjs
node tests/compose-masking.mjs
QA_MOBILE=1 node tests/compose-masking.mjs
node tests/compose-render.mjs --stress --limits
node tests/compose-output.mjs
node tests/offline.mjs --dist
```

These tests use separate browser storage. The UI suite includes Chrome and WebKit desktop and mobile emulation. Test camera files, installed Safari, physical phones, GPU memory and stylus behavior on target devices before extrapolating desktop measurements.

## Organizing a stack

Press **Cmd/Ctrl K** to find tools in either workspace. In Compose, **Cmd/Ctrl G** or the folder button opens **Group layers**. Choose two endpoints in the stack. All layers between them go into the group. If a range crosses a clipping pair or a group boundary, the whole pair or subgroup comes along.

- Click the chevron to collapse a group. The eye changes the visibility of the entire group while preserving each layer's visibility.
- Click the name to rename, blend, fade, move, duplicate or ungroup. The renderer applies the group's opacity once, after stacking its children. A group isolates all its adjustment layers. Ungrouping removes that isolation, the group mask and the group blend.
- In **Edit group**, drag in the preview to position the group. For exact placement enter offsets in document pixels, a uniform scale and a clockwise angle. The preview shows all three changes together. Scaling and rotation use the center of the combined layer bounds, including hidden layers and clipping pairs. Unlock members first. A masked adjustment stays fixed to the canvas and blocks a group transform.
- Choose **Group mask** to crop the combined result with a rectangle or ellipse. Choose **Move mask** and drag in the preview to change its center. **Move group** shifts the mask and all layers together. Set the center, dimensions and angle in the original document coordinates. **Invert** keeps the outside. **Feather %** softens an ellipse inward. The mask and any nested masks follow the transform.
- **Apply** records one undo step. Reopen the group to edit the mask or choose **None** to remove it. Transform fields reset because the layers now carry the new positions, scales and angles.
- Nest up to four groups. New layers join the active layer's group. Moving a layer next to a layer in another group transfers it there. A clipping pair travels together.
- For a local correction, add an adjustment above the target, set brightness, contrast or saturation and choose **Mask adjustment**. Drag out a selection or a gradient. Switch to the mask brush to fine-tune the edges. The underlying alpha stays intact.

The [group tests](../tests/compose-groups.test.js) and [transform tests](../tests/compose-group-transform.test.js) check the saved project, ordering and clipping constraints. Run [the interaction tests](../tests/compose-groups.mjs) with the same Playwright setup as the other Compose checks.
