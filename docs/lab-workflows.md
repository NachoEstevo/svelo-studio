# Preparing Luma edits for a photo lab

Use Luma for the edit and a color-managed proofing application for the paper preview. Luma works in 8-bit sRGB. Its clipping indicators show tonal limits, and its `.cube` files apply creative color adjustments. Neither predicts which colors a specific paper can reproduce.

## Prepare the file

1. **Keep the master.** For a tagged wide-gamut original, convert a copy to sRGB before importing for a predictable handoff. If the file is untagged, confirm the source space with the photographer or scanner operator. Assigning a profile changes how existing numbers are interpreted. Conversion changes the numbers to preserve appearance. [Adobe’s profile guide](https://helpx.adobe.com/photoshop/desktop/adjust-color/color-profiles/change-a-documents-color-profile.html)
2. **Crop to the print shape.** A 6000 × 4000 image cropped to 5 × 4 can retain 5000 × 4000 pixels, enough for 250 pixels per inch at 20 × 16 inches. Check the lab’s trim preview for faces, signatures and borders.
3. **Export at full resolution.** For a proofing round trip, export PNG and verify that the proofing application recognizes sRGB. For Bay Photo, save the finished copy as a flattened 8-bit RGB baseline JPEG at maximum quality, with sRGB embedded. [Bay Photo’s file requirements](https://support.bayphoto.com/hc/en-us/articles/40266583579795-How-Should-I-Prepare-My-Files-File-Size-File-Preparation-Guidelines)

## Proof for the exact product

Use a calibrated, profiled display. Select the lab’s ICC profile for the chosen surface as the **proofing device only**. Leave the delivery file in sRGB. The labs recommend different proof settings.

| Lab and product | Proof settings | Order settings for an intentional grade |
| --- | --- | --- |
| WhiteWall | Download the [exact finish](https://service.whitewall.com/hc/en-us/articles/213813645-Does-WhiteWall-offer-ICC-color-profiles), even for matte versus glossy versions of one paper. Use [relative colorimetric with black point compensation](https://service.whitewall.com/hc/en-us/articles/4411253031441-How-does-soft-proofing-work). Paper color simulation is optional. | Set [image optimization](https://service.whitewall.com/hc/en-us/articles/4411252872593-What-is-the-automatic-image-optimization) to 0%. Check sharpening separately. |
| Bay Photo | Use [perceptual rendering with black point compensation](https://support.bayphoto.com/hc/en-us/articles/40340776767763-Bay-Photo-Lab-s-ICC-Profiles-and-Soft-Proofing). Disable paper and ink simulation. | Skip [color correction](https://support.bayphoto.com/hc/en-us/articles/40336165778067-What-is-Color-Correction) to keep deliberate exposure and white balance choices. |
| Saal Digital, Hahnemühle Photo Rag | For this [matte cotton paper](https://www.saal-digital.com/service/professional-zone/hahnemuehle-fineart-photo-rag-r/), use relative colorimetric with black point compensation. Disable RGB number preservation and paper simulation. | Disable [automatic enhancement](https://www.saal-digital.com/service/professional-zone/guide-to-image-preparation/) on edited files. |

Toggle the proof while watching saturated colors, skin and shadow separation. If a red fabric loses texture, use **Color mixer** to reduce red saturation on a separate print copy, then proof again. Order a small test print on the final stock. Include a crop at final print scale to judge sharpening. Check it under consistent light, then under the actual display lighting. [Bay Photo recommends 5000 K and a color rendering index of at least 90](https://support.bayphoto.com/hc/en-us/articles/55725273215891-The-Importance-of-Good-Lighting-When-Previewing-Test-Prints).

## Compare two scans of the same negative

Richard Photo Lab’s operators adjust individual frames to the requested brightness and color balance. Its [scanning service](https://richardphotolab.com/pages/scanning) and [scanner comparison](https://richardphotolab.com/blogs/post/its-back-noritsu-vs-frontier) explain why a single frame cannot establish a universal scanner look.

- Request the same color negative on both machines with the same instructions. Include daylight, mixed light, skin, saturated colors and a dark textured area across several frames. Record film stock, processing, scan tier and operator instructions.
- Import both untouched files and alternate with the arrow keys. Match framing and displayed size for color judgments. Inspect each at 100% separately for halos, grain and lost detail. Even at the same tier, [Richard’s Noritsu and Frontier scans differ in pixel dimensions](https://help.richardphotolab.com/kb/film/what-are-the-sizes-of-richards-film-scans).
- In a second pass, match only exposure and a known neutral patch. Compare remaining hue differences and shadow separation, then print both at the same size on the same paper with corrections off. Record which version serves the photograph. This tests the delivered scans without inferring a proprietary scanner transform.
