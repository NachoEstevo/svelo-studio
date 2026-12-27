# Brush response

Paint and erase send only the changed rectangle to the GPU. Intersect also keeps the selection from just before the stroke. Extending the stroke can therefore reveal part of the original shape again. Moving or flipping the photo, restoring a revision and changing the membership of a layer invalidate cached paint as needed.

The GPU stores one 8-bit coverage channel. Six layers at 1536 × 1024 occupy 9 MiB of texture data, down from 36 MiB. These are logical texture sizes. Driver allocation, the active 2D canvas, decoded masks and the separate intersection layers take additional memory. Removing the last brush releases the full-size array. The stored strokes and PNG selections are unchanged.

## Drawing and readback

Run the [painting check](http://127.0.0.1:4173/tests/brush-performance.html) after starting the local studio. A 1920 × 1280 photo uses six bitmap masks. Append 56 pressure samples to a stroke, starting with 80 strokes already on the same layer. The following numbers are median / 95th percentile in milliseconds on an Apple M4 Pro.

| Operation | Chrome 159 before | Chrome 159 now | WebKit 26 before | WebKit 26 now |
| --- | ---: | ---: | ---: | ---: |
| Submit an added segment | 42.8 / 45.2 | 0.9 / 1.5 | 34 / 36 | 1 / 1 |
| Draw and read a pixel | 49.2 / 51.7 | 5.9 / 7.3 | 40 / 42 | 6 / 6 |
| Frame interval with readback | 50.0 / 66.6 | 16.7 / 16.8 | 41 / 43 | 17 / 18 |
| Erase and read a pixel | 49.0 / 50.2 | 4.5 / 6.7 | 40 / 44 | 6 / 7 |
| Intersect and read a pixel | 49.6 / 59.9 | 5.9 / 6.8 | 42 / 45 | 6 / 6 |

The timer starts after the animation frame callback begins. Reading one pixel synchronizes GPU work. Creating a new mask, replaying a history step and starting a large intersection can cost more. This is a warm brush benchmark.

The test compares every channel of each frame with a full replay. It also checks nonaligned row widths, clipped strokes, controls with identical point counts, cached thumbnail generation, undo and orientation. All six frames measured before the change had the same hashes after the change within each browser. Different browser canvas implementations can round coverage differently.

## Pointer input in the editor

Use the [optional Playwright setup](../browser-check/README.md#run-the-checks) and run `node tests/brush-input.mjs`. The script opens an isolated library on the bundled Fitz Roy photo, seeds 80 strokes on a brush layer, moves the mouse through three more strokes and verifies 83 strokes after a reload. These numbers measure time from the browser's pointer event listener to the next WebGL preview draw call. They exclude device sampling, compositor and physical display latency.

| 2560 × 1707 preview | First event per draw, before → now | Latest event per draw, before → now | New stroke after idle, before → now |
| --- | ---: | ---: | ---: |
| Chrome 159 | 43.6 / 45.6 → 1.0 / 1.2 ms | 43.6 / 45.6 → 1.0 / 1.2 ms | 55.7–59.9 → 6.2–12.6 ms |
| WebKit 26 | 39 / 41 → 12 / 17 ms | 39 / 41 → 7 / 11 ms | 40–46 → 4–14 ms |

Several pointer events can feed one frame. The three strokes delivered 171 events. Chrome submitted 169 and 171 draws respectively, WebKit 170 and 115. The runner pauses at least 9 ms between moves and allows thumbnail updates between strokes. The before run used commit `9ce48bb`. Results vary with browser scheduling and foreground load.
