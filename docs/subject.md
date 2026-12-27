# Subject and sky masks

In **Masks**, choose **Subject** and click inside a person, animal or object. On the Torres del Paine sample, try the orange jacket. For a landscape, choose **Sky** to find the bright region above a skyline. Both actions add an editable brush mask.

Inspect the overlay. Paint to add missing detail, erase stray areas or intersect the mask with a smaller selection. Limit by light and color to isolate a particular tone. A foreground object against a similarly colored background may need a second pass. A sky behind trees, a reflection on the water or a very dark scene may require manual painting.

## How selection works

- **Subject** uses Google's [MediaPipe MagicTouch model](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20MagicTouch.pdf) in a disposable Web Worker. The worker loads a local 6.2 MB model and 3.7 MB WebAssembly SIMD runtime on demand. It feeds a 512 × 512 image and a small location marker into the model. The selected subject depends on where the user clicks. Adjacent people may merge, and thin features may disappear.
- **Sky** uses local image analysis. A candidate region grows from the upper edge, penalizing sharp transitions, texture and unlikely colors. A continuous horizon estimate reduces spill into foreground reflections. Sky selection needs no model.
- A joint bilateral upsample uses the higher-resolution photo to refine edges. The result is a grayscale PNG with a maximum long edge of 1,536 pixels. Each selection releases its worker, weights and scratch memory. Reopening an edit loads the mask without running inference again.

The [runtime and model notice](../assets/subject/NOTICE) records exact versions, hashes and sources. Both are distributed under [Apache 2.0](../assets/subject/LICENSE). The TensorFlow Lite runtime executes only the bundled model. No photo or selection coordinates are sent to an external service.

## Verification

Run `node --test tests/subject.test.js` for the synthetic skyline, empty selection and transparency checks. With the studio running, open the [browser fixture](http://127.0.0.1:4173/tests/subject.html) for two landscapes and a hiker. It checks the masks on the sample photos and displays them beside their sources.

On the reference Mac, Chrome and WebKit passed all ten fixture checks with no external requests. A sample run took 232–233 ms for the hiker and 124–147 ms per sky. These timings start with decoded images and include creation of the worker and output PNG. They exclude opening a photo, preparing the upright preview and applying the mask. Separate interaction tests in both browsers covered duplicate, visibility, paint, erase, intersect, undo, local exposure, reload and a 90° rotation.
