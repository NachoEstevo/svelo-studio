# Preparing Svelo edits for a photo lab

For a lab that accepts sRGB, make the main edit first, preview the paper with the lab’s ICC profile, then make paper-specific corrections on a print copy. Svelo’s [soft proof](proof.md) changes the preview only. Keep the lab profile out of the delivery file. The [five-paper comparison](paper-comparison.md) shows how much the same blue can change between two finishes.

## Prepare the file

1. **Keep the master.** Keep a wide-gamut original. If the file is untagged, confirm the source space with the photographer or scanner operator. Assigning a profile changes how existing numbers are interpreted. Conversion changes the numbers to preserve appearance. [Adobe’s profile guide](https://helpx.adobe.com/photoshop/desktop/adjust-color/color-profiles/change-a-documents-color-profile.html)
2. **Crop to the print shape.** A 6000 × 4000 image cropped to 5 × 4 can retain 5000 × 4000 pixels, enough for 250 pixels per inch at 20 × 16 inches. Check the lab’s trim preview for faces, signatures and borders.
3. **Plan the output.** For an sRGB order, choose **sRGB · Lab delivery** in the proof input selector and export sRGB. An sRGB photo already uses that input. For a lab that accepts tagged Display P3, a P3 edit can use **Display P3 · Edited photo** with a [16-bit P3 PNG or TIFF](raster.md). The screen setting controls presentation separately.

## Proof for the exact product

1. Use a calibrated, profiled display. Download the ICC file for your lab, process and surface. Extract it from its archive if necessary.
2. Click the filename below the photo and choose **Soft proofing**. Load the printer’s RGB or CMYK `.icc` or `.icm` file. Set the intent, black point compensation and paper white according to the table below.
3. Choose **Create a print copy** the first time you prepare a separate grade for this paper. Click **Preview proof**. The copy has its own history and takes additional space in the browser library.
4. Toggle **Gamut** on the photo to locate likely trouble spots. Pink marks the printer limit. If you also loaded an RGB display profile under **Check a monitor profile**, cyan marks the display limit and gold marks both. These boundaries are estimates. Clipping warnings identify tonal extremes separately.
5. Turn the warnings off to judge the rendering. Click the profile name to change settings or **×** to leave the proof. Reopen **Soft proofing** to reuse the profile in the same tab. Leave **Create a print copy** unchecked when comparing profiles on the same edit.

| Lab and product | Proof settings | Order settings for an intentional grade |
| --- | --- | --- |
| WhiteWall | Download the [exact finish](https://service.whitewall.com/hc/en-us/articles/213813645-Does-WhiteWall-offer-ICC-color-profiles), even for matte versus glossy versions of one paper. Use [relative colorimetric with black point compensation](https://service.whitewall.com/hc/en-us/articles/4411253031441-How-does-soft-proofing-work). Paper color simulation is optional. | Set [image optimization](https://service.whitewall.com/hc/en-us/articles/4411252872593-What-is-the-automatic-image-optimization) to 0%. Check sharpening separately. |
| Bay Photo | Use [perceptual rendering with black point compensation](https://support.bayphoto.com/hc/en-us/articles/40340776767763-Bay-Photo-Lab-s-ICC-Profiles-and-Soft-Proofing). Disable paper and ink simulation. | Skip [color correction](https://support.bayphoto.com/hc/en-us/articles/40336165778067-What-is-Color-Correction) to keep deliberate exposure and white balance choices. |
| Saal Digital, Hahnemühle Photo Rag | For this [matte cotton paper](https://www.saal-digital.com/service/professional-zone/hahnemuehle-fineart-photo-rag-r/), use relative colorimetric with black point compensation. Disable RGB number preservation and paper simulation. | Disable [automatic enhancement](https://www.saal-digital.com/service/professional-zone/guide-to-image-preparation/) on edited files. |

## Adjust the print copy and deliver it

If folds in red fabric merge in the proof, sample a red midtone in [Point Color](color-science.md). Turn on **Show range** and check whether the selection includes skin. If it does, restrict the point to a mask of the fabric. Turn off the range view and gently reduce **Chroma** until the folds separate. Compare with the original proof. Preserving detail matters more than clearing every warning.

Export at the size the lab requests. For Bay Photo, use a flattened 8-bit RGB baseline JPEG at maximum quality with sRGB embedded. Check the [file requirements](https://support.bayphoto.com/hc/en-us/articles/40266583579795-How-Should-I-Prepare-My-Files-File-Size-File-Preparation-Guidelines) and select the order settings above. A proof left on screen will never bake the paper simulation into the file.

Order a small test print on the final stock. Include a crop at final print scale to judge sharpening. Check it under consistent light, then under the actual display lighting. [Bay Photo recommends 5000 K and a color rendering index of at least 90](https://support.bayphoto.com/hc/en-us/articles/55725273215891-The-Importance-of-Good-Lighting-When-Previewing-Test-Prints).

Reopen the active proof and choose **Print check sheet**. Record the paper, viewing light, any lab corrections and observations. If you measured patches, add the CIELAB readings under the same measurement conditions. Save the printable HTML file alongside your project before closing the tab.

## Compare two scans of the same negative

Richard Photo Lab’s operators adjust individual frames to the requested brightness and color balance. Its [scanning service](https://richardphotolab.com/pages/scanning) and [scanner comparison](https://richardphotolab.com/blogs/post/its-back-noritsu-vs-frontier) explain why a single frame cannot establish a universal scanner look.

- Request the same color negative on both machines with the same instructions. Include daylight, mixed light, skin, saturated colors and a dark textured area across several frames. Record film stock, processing, scan tier and operator instructions.
- Import both untouched files and alternate with the arrow keys. Match framing and displayed size for color judgments. Inspect each at 100% separately for halos, grain and lost detail. Even at the same tier, [Richard’s Noritsu and Frontier scans differ in pixel dimensions](https://help.richardphotolab.com/kb/film/what-are-the-sizes-of-richards-film-scans).
- In a second pass, match only exposure and a known neutral patch. Compare remaining hue differences and shadow separation, then print both at the same size on the same paper with corrections off. Record which version serves the photograph. This tests the delivered scans without inferring a proprietary scanner transform.
