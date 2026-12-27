# Svelo roadmap

Keep first edits simple. A photographer should be able to sample a cheek, see which pixels will change and limit the adjustment to one person without leaving the image. Detailed range controls and mask refinement stay available for harder photographs.

## Available on main

| Area | Workflow | Check |
| --- | --- | --- |
| [Point Color and Skin](color-science.md) | Choose up to six references. Adjust hue, chroma and lightness in OKLCH, refine the feathered range and limit a correction to a mask. Start with a person's own skin tone. | Red hue wrap, neutrals, skin lightness, same-colored background, independent samples and global LUT round trip. |
| [Subject, people and sky](subject.md) | Select a subject or face from a click, target portrait regions or isolate the sky. Refine with a pressure brush, eraser, intersection and hue or lightness restrictions. Duplicate and invert masks. | 280 evaluations per browser on 240 held-out images. Undo after reloading a deleted sky mask restores the original pixels. |
| [Optics and repair](optics.md) | Trace a perspective guide, adjust radial distortion and color fringes, or trace a wire with Patch. Set a source for Heal or Clone. | Preview, native zoom and tiled export agree on tested fixtures. Synthetic corrections on 489 real images in two browsers. |
| Looks and black & white | Mix monochrome channels, tune grain size and roughness, import or save LUTs and use global presets. | Local corrections stay with the image. A grade that exceeds the six-sample limit stops before replacing edits. |
| [Camera files](raw.md) | Develop supported RAWs to linear camera data. Meter and adjust signed, extended-range values before rendering. Reopen older edits or develop a copy. | Real CR2, ARW, NEF and RAF smoke tests. Generated DNG ramps and a color outside sRGB survive the relevant high-precision path. |
| [DCP HueSatMap](huesat.md) | Toggle the camera color correction independently of the profile matrices. | Linear and sRGB value lookup, one or two tables, Blood meter, P3 preview and PNG16 export. |
| [DCP rendering](profile-look.md) | Enable the look table, natural spline tone curve or baseline exposure offset separately. | 4,296 RGB profiles, six real camera files and P3 PNG16 comparison against Blood. |
| [Camera color](white-balance.md) | Select a matching dual-illuminant profile, set Kelvin and tint, sample a neutral or restore recorded gains. | Reversed illuminants, analog gain, body calibration, spectral reference and DCP relinking. [Eight chart RAWs and an independent Core Image comparison](camera-check/README.md). |
| [Channel reconstruction](reconstruction.md) | Estimate missing color in partially saturated camera channels. | One and two lost channels, conflicting edges, complete clipping, zoom and tile seams. |
| [Fujifilm X-Trans](fuji.md) | Edit the linear preview during full-quality development. | Parallel full development matched every serial 16-bit sample on an X-T1, X-T2, X-T4 and X-T5. The X-T4 took 2.30 s in Chrome and 2.29 s in WebKit. |
| [RAW portraits](portrait-raw.md) | Compare isolated grain, fine contrast and sampled skin color on a movable native crop. Earlier edits keep their original filter. | Six real portraits from Sony, Fujifilm and Nikon at ISO 2000–12800 in Chrome and WebKit. |
| [High ISO](high-iso.md) | Reduce coarse noise, retain hair and fabric texture and adjust skin protection. | Synthetic references, a simulated portrait and local patches from an X-T10, X70 and Sony α7C. |
| [Adaptive RAW detail](raw-detail.md) | Measure the photo, control luminance and color noise separately and inspect directional X-Trans sharpening at 100%. | Synthetic noise, fabric, slanted edges, tile seams, X-H1 and X-T4 controls, and a P3 PNG16 project round trip. |
| [Display and delivery](display.md) | Check native P3 presentation, switch between sRGB and P3, inspect in Lab D65 and deliver [tagged 16-bit PNG and TIFF](raster.md) individually or in batches. | Browser compositor patch, out-of-sRGB color, P3 import and re-export, 64 independent TIFF inputs and full-resolution 16-bit ramp checks. |
| [Soft proofing](proof.md) | Load a printer ICC profile and optionally a monitor profile. Set intent, black point compensation, paper simulation and gamut warnings. Create a separate print copy. | [Five profiles](paper-comparison.md), six intent/profile combinations. Proofing leaves the delivery file untouched. |
| [Project exchange](project.md) | Save a photo with its history and LUTs, pair a sidecar with its original, or create a local recovery point. | Restore into a clean browser, validate older states, reject corrupt data and verify image identity. |
| [Batch delivery](project.md#export-a-shoot) | Search and rate a library, sync global edits and export a selection with names, progress, cancel, resume, retry and ZIP. | Selected files keep their own geometry and local adjustments. Successful files survive a failed item. [ZIP64, quota recovery and separate parts](batch-zip.md). |
| [Performance and recovery](validation.md) | Use a reduced preview and a bounded native zoom window. Stop imports after the current file. Restore WebGL resources after a graphics interruption. | 24 MP synthetic timing, preview and export parity, simulated context loss and subsequent edits on Chrome and WebKit. |

## Next work, in order

### 1. Validate against matched exposures and more cameras

- Follow up on the [X-H1 stage portrait](portrait-raw.md), where the skin filter had little effect. Test different complexions under mixed light, makeup, backlighting, similar backgrounds and multiple subjects. Include a reference selection per scene. Compare spill, retained lightness detail and edge artifacts at 100% before changing defaults.
- Photograph the same scene across ISO settings with fixed framing and a low-noise reference. Compare skin, hair, shadow color and fabric at native size on Bayer and X-Trans sensors. Check how often Auto confuses texture with noise.
- Measure peak memory, main-thread stalls and time to a usable preview for multiple camera modes. Test parallel X-Trans under memory pressure on mobile hardware and compare worker counts against power use on long batches.
- Exercise large shoots, 80-step mask histories, storage exhaustion and interrupted saves on low-memory devices. Test current Safari, Firefox, iOS and Android on hardware. Record input latency separately from GPU throughput.

### 2. Characterize cameras and physical displays

- Measure HueSatMap color error on physical targets under both calibration lights and intermediate temperatures. Evaluate creative look tables, profile curves and exposure offsets separately. Compare [channel reconstruction](reconstruction.md) with bracketed exposures on hair, clouds and colored LEDs.
- Validate P3 panels with independent measurements. Assess high-precision raster reimport, a P3-input proof and explicit LUT primaries. Keep HDR delivery behind a verified display and file path.
- Compare RAW development against a separate decoder and measured charts under known illuminants. Report per-camera errors and clipping. Maintain a small redistributable camera corpus with reference outputs.

### 3. Validate print and larger deliveries

- Compare proof copies with physical lab prints under controlled light. Record the actual profile, stock, rendering intent and lab correction settings.
- Test high-precision TIFF and profile-aware batch output against lab and application requirements. Extend project exchange to a multi-photo shoot with referenced originals and versioned migration fixtures.
- Measure whether on-disk streaming is needed for large ZIP exports and long brush histories. Keep bounded memory, cancellation and recovery tests for each supported browser.

The [verification notes](validation.md) describe the current machines, sample files, limits and reproduction steps.
