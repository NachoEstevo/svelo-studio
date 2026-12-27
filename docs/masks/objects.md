# Picking small subjects

Press **M**, choose **Subject** and drag around one person, animal or object. Leave a little room along the outline. Place the center over the subject. On a hollow shape such as a bicycle, a click on a solid part can work better. Press **Esc** to cancel. **O** shows the selection, **Shift O** cycles its appearance and **Alt** erases while painting.

Try the hiker in **Torres del Paine**. Draw from just above the hood to the grass below the boots. Press **Shift O** twice from the default red overlay to check the space between the camera and jacket in white on black. Open **Combine masks** to subtract another subject. Use **Invert** to work on the background.

## Measured against annotations

We used 400 distinct COCO photos with a labeled subject covering 0.3% to 5% of the frame. None appeared in the 1,100 general, horizon and landscape test photos. Half were used to compare window sizes and edge behavior. The table reports the other 200, split evenly among four groups.

Scores are mean intersection over union for one instance per photo, including empty predictions as zero. Each cell shows Chrome 159 / WebKit 26 on an M4 Pro. These are simulated prompts from human annotations. They measure segmentation given a location. Svelo does not find and rank every object automatically.

| Subject | Interior click | Center click | Box |
| --- | ---: | ---: | ---: |
| Animals | 65.33 / 65.53% | 65.88 / 66.14% | 76.25 / 76.26% |
| Vehicles | 56.41 / 56.52% | 45.95 / 45.99% | 58.97 / 59.46% |
| Other objects | 52.84 / 52.75% | 49.97 / 50.01% | 70.55 / 70.39% |
| People | 68.91 / 68.87% | 59.14 / 59.17% | 70.30 / 70.29% |
| **All 200** | **60.87 / 60.92%** | **55.23 / 55.33%** | **69.02 / 69.10%** |

In Chrome, the box beat the center click on 142 of 200 photos. In both browsers, 12 box selections scored below 20% overlap, including two with no usable selection. Five of the twelve were vehicles. For comparison, the center click fell below 20% in 36 photos in Chrome and 35 in WebKit. The interior click fell below it in 26 photos in each browser.

Median time per boxed selection was 161 / 167 ms, compared with 167 / 172 ms for the interior click. These local times include worker startup, inference, refinement, PNG encoding, decoding and reading the mask. They exclude loading the source image, drawing the prompt and saving the edit.

## How the test works

- The interior click uses the point furthest from both the background and frame. The [test harness](../../tests/mask-quality.js) expands the annotated rectangle by 14–34% on each axis, offsets its center by up to 9% of the subject dimensions and clips to the photo. The center click and box use exactly the same center.
- The [box tool](../../lib/subject-box.js) keeps a context window 3.5 times the width and height of the drawn box, subject to the image bounds and a 24-pixel minimum span. It runs MagicTouch once with the center as the click. Coverage falls off over 10% of the box dimensions outside each edge. An opaque, full-frame grayscale mask keeps the selection editable like a click.
- The [reproduction steps](README.md#test-small-subjects) prepare the annotations and files locally. Reference photos and masks stay outside the repository.
