# Replace a sky

![Svelo with Rose over Fitz Roy and Move sky selected](images/replace-sky.jpg)

1. Press **M** and choose **Sky**. Check the overlay for reflections, branches, cables and gaps. **O** toggles the overlay. If detection misses the horizon, choose **Try skyline detection** or paint a **Brush** mask and use **Use mask for sky**.
2. Choose **Replace sky**. Click a sample or **Add sky** to use your own photograph. Drag on the photo in **Move sky**. Align the horizon, match the scale of clouds and use **Flip** to match the direction of the light.
3. Adjust **Sky exposure** and **Blend**. Try a small amount of **Match foreground light** for a different time of day. It changes brightness and color across the original image. At zero, fully unselected pixels keep their original values.
4. At 100%, open **Position, warmth & edges**. Negative **Shift edge** shrinks the selection. Positive values extend it. Use **Refine mask** to add and erase with the brush. Hold Space to pan while zoomed in. Paint beyond the original band only if the replacement still covers the new area.
5. Hide the mask to compare, or choose **Move sky → Restore original** to keep the selection for other edits. Undo, redo and project files preserve the placement. A photo has one active sky. A second replacement moves the effect to the new mask. Deleting its mask also removes the sky.

[Open the Fitz Roy example](http://127.0.0.1:4173/?example=sky) to inspect an editable replacement. For a clipped RAW, Svelo may change exposure in a temporary image used for sky detection. Your development stays untouched. [Compare the two masks on actual camera files](masks/sky-raw.md).

If the sky misses tiny gaps between leaves, add a radial mask around the canopy and raise **Limit by light & color → Dark limit** until the leaves disappear from the overlay. Select **Sky → Combine masks → Add** and choose the radial layer. See the [backlit tree example](masks/sky-raw-samples.md#filling-small-gaps-by-hand).

## What the studio saves

The [four included skies](../assets/skies/README.md) are local CC0 photographs. Rose is a low-resolution source. Check fine detail at delivery size before printing. **Add sky** accepts opaque JPEG, PNG and WebP photos up to 48 MiB, 64 megapixels and 32,768 pixels on the longest side. Svelo normalizes orientation and color, then saves a high-quality sRGB JPEG copy up to 4,096 pixels on the longest side. Embedded data is limited to 10 MiB after base64 encoding. Custom skies travel inside the edit history, including [sidecars](project.md). Keep the original sky separately.

The renderer samples the sky in linear light and blends it with the developed image before Point Color and finishing effects. A wide-gamut RAW gets an sRGB-to-P3 conversion. Sky exposure is independent of the original camera development. Local adjustments can affect the replacement. The optional foreground match uses average light and hue. It cannot cast shadows or reconstruct a reflection. Check water separately. A saved selection is editable and can be reused without running the model again.

## Verification

The [sky renderer tests](http://127.0.0.1:4173/tests/sky.html) exercise linear blending, mask visibility, delivery tiles, P3, orientation and brush edits. In Chrome and WebKit, mixing black and white at 50% produced sRGB 188. A custom sky edited on Fitz Roy, exported, saved as a portable project, then reopened in the same browser produced byte-identical PNGs.

The [photograph benchmark](http://127.0.0.1:4173/tests/mask-corpus.html) can also run **Replace skies** on the [selection corpus](subject.md). It compares a full rendered sky against an unedited frame and measures how often the foreground changes by more than eight 8-bit code values in any RGB channel. Unlabeled pixels and rejected selections stay out of the pooled change ratio. A rejected photo still counts as a miss for selection accuracy.

A separate delivery test used two Fujifilm RAFs and two Canon CR2s. Reopening a saved project or changing export tile size reproduced each of the eight full-size Display P3 TIFF16 results within its browser. Over 924,560 sampled locations, the largest difference between the native view and 16-bit output was under half an 8-bit level. This checks rendering with saved masks independently of detector accuracy. A Chrome project reopened in WebKit showed small differences in the decoded JPEG sky. Mean absolute differences in the sampled replacement regions ranged from 0.23 to 0.48 of an 8-bit level.
