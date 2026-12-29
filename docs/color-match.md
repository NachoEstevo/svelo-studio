# Color match

In Develop, expand **Color** and choose **Color match…**. You can also search for “reference” in Find tools. Pick a local JPEG, PNG or WebP. Svelo compares the current edit, including its crop, against the entire reference. The reference stays on your device and is discarded when the dialog closes.

- **Tone and palette** adjusts the master RGB curve, saturation and three grading wheels.
- **Tone only** keeps the current color controls and adjusts the master curve.
- **Palette only** keeps the curve and adjusts saturation and grading.
- **Amount** scales the change from the current edit. Toggle **Before** to compare. **Cancel** or Escape discards the preview.
- **Protect detail** checks for new shadow or highlight clipping in the rendered candidate. It can lift blacks or lower whites on the master curve, or adjust grading luminance in palette mode. If a warning remains, try less Amount and check clipping in Develop with J.

**Apply match** records changed settings as one undoable edit. Refine them in Tone curve, Color and Color grading. Save a preset to reuse the result without keeping a reference file.

The estimate uses small sRGB previews, five brightness percentiles and weighted color differences in shadows, midtones and highlights. Transparent areas and strongly saturated subjects have less influence on the estimated cast. Matching works best with similar subjects and lighting. A heavily stylized LUT, black-and-white conversion or very different scene can limit the resemblance. The clipping check samples the preview and can miss small areas in a full-resolution export.
