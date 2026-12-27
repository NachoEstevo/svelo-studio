# Luma roadmap

The priority is to get from a folder of photos to a consistent, exportable set of edits without losing the originals or interrupting a drag. The browser stays local. The editing canvas stays visible while adjusting a photo.

## Shipped in this iteration

The [test report](validation.md) describes coverage and the remaining device checks. The [color science notes](color-science.md) separate observations from proposed algorithms.

| Priority | Work | Acceptance check |
| --- | --- | --- |
| P0 | Verify the controls | Each independent color and spatial control changes the expected pixels in a representative fixture. Conditional controls are explained. Neutral settings preserve the source. |
| P0 | Keep edits intact | Reopen old sessions, switch photos during edits, undo, branch history, and export with the same geometry. Report storage failures instead of implying a save succeeded. |
| P0 | Measure performance | Separate LUT generation, preview with histogram, zoom and export. Keep large originals out of the per-frame path. Verify output size and tile boundaries. |
| P1 | Simplify navigation | Use one compact tool switcher for editing, crop, masks, presets, LUTs and history. Keep selection visible, respect reduced motion and support keyboard navigation. |
| P1 | Make the app speak English | Cover labels, warnings, shortcuts, accessibility text, help, sample data and docs. Preserve user filenames and named looks. |
| P1 | Make LUTs a first-class workflow | Import, mix, name, save, reuse, rename and export. Prevent double application. Keep a clear boundary between a global LUT and a preset that includes detail and effects. |
| P1 | Add controls with visible photographic value | Independent clipping overlays, live RGB sampling, primary calibration, sharpening radius and edge masking. |
| P1 | Organize a shoot | Search a grid, filter by rating, identify edits, and reuse global adjustments across photos without overwriting local masks or crops. |
| P1 | Measure an edit | Pin an opaque 5 × 5 sample. Compare before and after RGB, CIELAB D65 and ΔE00 without clipping warnings or overlays contaminating the measurement. |
| P1 | Prepare a lab file | Tag JPEG and PNG exports as sRGB, set print density independently of pixel count and preview physical dimensions. |

## Next releases

The next two tracks can progress together. Versioned projects are a dependency for changing the default rendering pipeline. The first new editing tool builds on the inspector.

### 1A. Selective color and proofing

- Turn a pinned sample into a feathered hue, chroma and lightness range. Preview the selected pixels, intersect with a spatial mask and adjust individual tones. Test faces beside similarly colored walls and near-neutral highlights.
- Give skin uniformity its own strength and limit the lightness change separately. Preserve local texture. Add a reversible monochrome channel mix and independent grain size and roughness.
- Add an optional proof view by loading a user-selected output ICC profile locally. Expose rendering intent and black point compensation, distinguish monitor from destination gamut and support a proof copy. Compare against the [five-profile reference](paper-comparison.md). Proofing must leave the delivery file unchanged.


### 1B. Safe project exchange

- Bundle original files, edit parameters, named looks, renderer versions and referenced LUTs into a portable project. Support small sidecars when the original is already on disk.
- Add recovery from a partial write, schema migration fixtures and clear storage usage. A project restored into an empty profile should match the reference render and all history steps.
- Add a cancellable batch export queue with naming templates, output dimensions, progress per file and a failed-item retry. Bound memory to a single original plus working buffers.

### 2. High precision and camera files

- Establish fixtures for linear ramps, near-black gradients, saturated primaries, wide-gamut charts and real RAW files with permission to redistribute them. Compare against a reference color-managed decoder.
- Introduce scene-linear working buffers, input/output transforms, display profiles, gamut warnings and 16-bit TIFF or PNG export. Check that smooth gradients survive editing and round trips. Introduce HDR only with a verified display path.
- Evaluate a maintained RAW decoder for camera coverage, binary size, local offline use and licensing. Isolate decoding in a worker. Support black and white levels, demosaicing, camera white balance and highlight recovery before promising camera support.

### 3. Local retouching and lens tools

- Add pressure-sensitive brush masks with add, subtract and intersect, luminance and hue range selection, and mask duplication. Test alignment after crops, flips, rotation, zoom and export.
- Add lens distortion and chromatic aberration correction, guided perspective and healing with reversible source pins. Avoid an extra resampling pass when combining geometric edits.
- Explore optional on-device subject and sky selection after brush refinement is reliable. Measure download size, latency and memory on integrated GPUs.

### 4. Release gates

- Test current Chrome, Safari and Firefox on desktop, then touch devices on iOS and Android. Include a real low-memory device, high-DPI display and WebGL context loss. Track input latency separately from render throughput.
- Compare maximum-size previews and tile exports against reference renders. Add color accuracy and peak-memory budgets once there is a representative camera corpus. A synthetic 24 MP workload alone cannot establish camera support.
- Keep a no-network editing path, a reproducible Wasm build and the previous stable renderer available for rollback.
