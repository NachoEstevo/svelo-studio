// These answers are shared by the visible guides and their plain text edition.
export const studio={
  path:'/',name:'Svelo',title:'Svelo — RAW photo editor in your browser',
  description:'Develop RAW photos, retouch skin, cut out objects and combine images with text and layers in your browser. Work locally or offline, without an account.'
}
export const examples={
  path:'/docs/examples/',name:'Editing examples',title:'Five interactive before and after photo edits | Svelo',
  description:'Compare five edits, from removing wires in Tokyo to replacing a sky in Patagonia. Open an editable copy with its original photo, masks and history.'
}
export const portrait={
  path:'/portrait/',name:'Portrait comparison',title:'Compare RAW skin texture and noise reduction | Svelo',
  description:'Open a RAW portrait on your device and compare the same 80 × 80 pixels under different skin protection and color settings. Inspect pores, grain and fine detail.'
}

export const guides=[
  {
    path:'/guide/',name:'First steps',title:'How to edit a photo in Svelo | Studio guide',
    heading:'Your first edit in Svelo',
    description:'Follow an edit from import to export. Try a sample, adjust exposure, inspect a color and keep an editable copy of your photo.',
    intro:'Svelo is a browser photo editor that develops RAW files on your device. Start with the sunrise on Fitz Roy or bring your own frame. You can try every step without an account.',
    image:'studio',alt:'Fitz Roy at sunrise in the editor with a color histogram, light controls and the filmstrip',
    caption:'Fitz Roy, Argentina · Andrew Svk',demo:['Explore five edits','/docs/examples/'],
    answers:[
      ['How do I start editing?', 'On your first visit, choose Open photos, drop files onto the welcome screen or choose Open folder. To practice, select Try sample photos. Fitz Roy opens with an edit called Andean light. Hold the backslash key to see the original or press C to compare versions.'],
      ['Where should I set exposure?', 'Press E for Edit. Try Auto, then press J to check for clipping. On the mountain sample, watch the bright face of the peak as you lower Highlights. Open Shadows until you can see detail along the ridge. Double-click a slider label to reset it.'],
      ['Can I change just one color?', 'Press D for Point Color and click the area you want to change. Press O to inspect the range. Narrow it until nearby colors fall outside the selection, then adjust hue, chroma or lightness. Press I to compare the original and edited RGB and Lab values at one spot.'],
      ['How do I crop and export?', 'Press R to crop, rotate or straighten the frame. Choose Export and set the format and long edge. For a small copy to share, try a 2048 px JPEG. For a print, check pixel dimensions first. Changing the ppi tag alone leaves the pixel count unchanged.'],
      ['How can I add text or combine photos?', 'Press Shift C to open Compose. Place a second photo, add type and move the layers on the canvas. Save the layers as a separate .svelo-compose file.', ['Learn to work with layers','/guide/compose/']],
      ['How do I keep the original and edit together?', 'Choose Projects from the filename menu and select Save project. The .svelo file includes the original and edit history. Open it to continue on a separate copy. Keep any external camera profiles alongside the project.'],
      ['Where did the sample photos go?', 'Importing your own photos hides samples from the filmstrip. Open the filename menu and choose Show samples to bring them back. You can also press B and choose Samples in the library.'],
      ['Can I use Svelo for client work?', 'Yes. You can use Svelo and its filters for personal and commercial projects, including paid work. You can deliver and sell your finished images without crediting Svelo. Separate terms apply to third-party photographs and other included resources.', ['Read the Svelo Studio License','/LICENSE.txt']]
    ]
  },
  {
    path:'/guide/raw/',name:'RAW and color',title:'Develop RAW files, use LUTs and export Display P3 | Svelo',
    heading:'From RAW to finished color',
    description:'Set white balance in Kelvin, recover partially clipped highlights, use a camera profile or a .cube LUT, and choose between sRGB and Display P3.',
    intro:'Svelo develops supported RAW files in scene-linear camera color. Set white balance and exposure before building a look. A warm grade is easier to judge when the starting gray is neutral.',
    image:'scene-linear',alt:'A Nikon D750 photo in Svelo showing the active camera profile and highlight controls',
    caption:'Camera profile and highlight reconstruction · Nikon D750',demo:['Open the editor','/'],
    answers:[
      ['Which files can I open?', 'Try DNG, Fujifilm RAF, Canon CR2 or CR3, Nikon NEF or Sony ARW. Decoding depends on the camera and compression, even within one extension. RAW files over 512 MiB are rejected. JPEG, PNG, 16-bit RGB TIFF, WebP and AVIF are also supported. HEIC and HEIF depend on the browser.'],
      ['When is a Fujifilm RAF ready?', 'On supported X-Trans files, Svelo lets you adjust the preview while Refining… is visible. Wait for it to finish before judging fine detail at 100%. Export waits for full development.'],
      ['How do I set a camera profile and white balance?', 'Start with Camera default under RAW or load a DCP made for that camera. Svelo blends compatible dual-illuminant matrices and can apply HueSatMap corrections. Under Color, start with As shot, sample neutral gray or set 2,000 to 25,000 K when camera metadata permits. Use Tint for the green–magenta axis.'],
      ['Can I recover a blown highlight?', 'Turn on Highlight guide. Amber marks values above reference white and red warns of possible sensor clipping. Reduce exposure, then toggle Reconstruct channels to inspect partially clipped areas. If every channel clipped, there is no measured color left to recover.'],
      ['How do I match another photo’s colors?', 'Choose Color → Color match and load a local JPEG, PNG or WebP. Choose tone, palette or both and adjust Amount. Use Before to compare, then Apply match. The curve, saturation and grading wheels remain editable.'],
      ['How do I reduce noise in a RAW?', 'Open Detail → Adaptive, choose Auto and inspect the photo at 100%. Try AI denoise to reduce noise in smooth areas. It works on your device. Check fine hair and fabric before applying it to a series.'],
      ['Where are the film filters?', 'Press P in Develop and open Film & street. Try Last Train on night signs, Brick Lane for muted city colors or Rice Paper for softer skin tones. Adjust Look intensity. Enable Film print curves to add editable RGB curves. The six downloadable 33³ LUTs are made for rendered sRGB images.', ['Download six .cube LUTs · ZIP','/assets/looks/Film-and-Street.zip']],
      ['Can I import or make a LUT?', 'Press L and choose Import for a 3D .cube file, from 2³ to 65³ and up to 32 MB. Set the table’s color space and strength. Save LUT keeps a 33³ table here. Export .cube shares the global look. Keep a preset for RAW development settings and a project for masks, crop and repairs.'],
      ['How can I preserve HDR values?', 'Open a scene-linear RAW in Develop. Choose Export, then OpenEXR · 32-bit linear RAW. Choose linear sRGB or P3 primaries in the receiving editor. The file keeps white balance, exposure and crop before tone mapping. Local edits, looks and retouching stay in the Develop project. The browser preview remains SDR.'],
      ['Should I export sRGB or Display P3?', 'Choose sRGB for general sharing. For a color-managed workflow, check the P3 preview on a compatible display and select Display P3 separately in a supported 16-bit PNG or TIFF export. Open Soft proofing from the filename menu to simulate a printer ICC profile before printing.']
    ]
  },
  {
    path:'/guide/masks/',name:'Masks and retouching',title:'Mask skies, retouch skin and remove wires in photos | Svelo',
    heading:'Edit one part of a photo',
    description:'Select a subject, combine masks, replace a sky, even out skin tones and remove wires with Patch. Practice each technique on a real photo in Svelo.',
    intro:'Use Masks to control where an adjustment applies. Use Patch to repair a distraction with nearby pixels. Press O to check mask edges and zoom to 100% before judging texture.',
    image:'replace-sky',alt:'Svelo’s Replace sky controls with a pink sky behind the granite peaks of Fitz Roy',
    caption:'A replacement sky over Fitz Roy · Andrew Svk',demo:['Try this sky','/?example=sky'],
    answers:[
      ['How do I select one object?', 'Press M and choose Subject. Click the object or drag a box around it. If the model misses a strap or picks up the background, add or erase with the brush. For a portrait, People can isolate a face, hair, clothing or skin.', ['Select the hiker','/?example=subject']],
      ['Can I select buildings or mountains?', 'In Develop, press M and open the menu next to Sky. Choose Buildings or Mountains and refine the selection with a brush. In Compose, open Object and choose a Landscape option. Check the outline on cliffs, dunes and reflections.'],
      ['How can I darken just a reflection?', 'Open the menu beside Sky and choose Water. Intersect it with a linear gradient and move the transition through the lake. The gradient now fades inside the water selection. Press Shift O to switch the overlay to white on black and check the shore.', ['Inspect the water mask','/?example=water']],
      ['How do I replace a sky?', 'Choose Masks → Sky → Replace sky. Drag a supplied sky or your own image into position. Match its brightness to the foreground, then adjust blend and foreground light. Inspect branches and gaps along the horizon. Refine missed edges with the brush.'],
      ['How do I even out skin without smoothing pores?', 'Press D, choose Skin and sample an evenly lit cheek. Limit to face, check the selection and adjust Even hue and Even chroma first. Keep lightness uniformity at zero to retain shading. For a noisy RAW, check Protect skin under Detail → Adaptive and compare at 100%.', ['Try the freckled portrait','/?example=skin']],
      ['How do I remove a wire from a photo?', 'Press Q for Retouch and choose Patch. Wire preset starts an 8 px line with Snap to wires enabled. Drag from one end to the other. For curves, choose Freehand. Keep the brush slightly wider than the cable. Split long paths where the background changes. If Auto breaks the edge of a sign, Alt-click a matching source for Heal or Clone.', ['Inspect three repairs in Tokyo','/?example=patch']]
    ]
  },
  {
    path:'/guide/compose/',name:'Layers and text',title:'Combine photos, cut out objects and add text behind a subject | Svelo',
    heading:'Put a title behind the mountains',
    description:'Build a layered photo in your browser. Learn to lift a foreground, refine a mask, set type, paint and export a transparent PNG with Svelo Compose.',
    intro:'Open the sample to separate the peaks from the sky. Drag the title down until the rock hides part of a letter. The foreground, text and photo each have their own layer.',
    image:'compose',alt:'The word Patagonia behind the peak of Fitz Roy, with three layers in the Svelo Compose panel',
    caption:'Fitz Roy, Argentina · Andrew Svk',demo:['Try the layered photo','/?example=compose'],
    answers:[
      ['How do I switch between Develop and Compose?', 'Press Shift C or choose Compose in the top bar. The first visit renders your photo with its current crop, masks and retouching. Choose Develop to return to the original history. After editing in Develop, choose Update from Develop on a linked layer to compare the two versions. A change in framing can affect a mask, so Svelo offers a separate layer in that case.'],
      ['How do I cut out one object?', 'Select a photo layer and press W. Click a subject or draw a box around it. Choose People, Hair, Sky or another region for a specific mask. Enable High detail before selecting to refine edges against a larger copy of the original. Press O to see the selection. Use Add or Subtract with the lasso, or press B to brush the edge. Lift selection creates a separate cutout and restores the base photo. Hide the base to see transparency.'],
      ['How do I retouch a photo layer?', 'Select an unlocked photo and press Q or choose Retouch in the left toolbar. Tap a spot with Patch or drag along a cable with Wire preset. Use Heal to match nearby color or Clone to copy detail exactly. Choose Set source and tap a clean area before painting. Each stroke adds a separate layer. Toggle its eye to compare. Group the repairs and photo to move them together.'],
      ['How can I remove a small object?', 'In Compose, select an unlocked photo, press Q and choose Remove. Click the distraction or draw a box around it. Use Add to extend the red area and Erase to protect details in turquoise. Auto fill suggests a method. Preview starts with Smooth. Try Smooth for sky, Texture for foliage or Generate for a complex background. Compare Natural, Detail and Soft under Generate. The local model can invent detail. It downloads when you or Auto fill choose Generate, open the removal example or use Save offline. Compare Before and After at 100%, especially around lettering and repeating patterns. Choose Apply to keep the repair on its own layer.', ['Try object removal','/?example=remove']],
      ['How do I change a portrait background?', 'Press W, choose People, click Select and choose Add color backdrop. Click the color swatch to change the fill. You can hide the Backdrop layer at any time. If the mask includes too much background, choose Object and drag a box around the person.', ['Try a portrait cutout','/?example=cutout']],
      ['How can I put text behind a person?', 'On a photo layer, choose Text behind foreground, type a title and select People. For a particular person, make a mask first and choose Current mask. Drag the title into place with Move. Change the typeface, spacing, outline or shadow in the side panel.'],
      ['How do I fill letters with a photo?', 'Choose Photo in text and enter a short word. Pick a solid background or leave it transparent. Select the photo to move it inside the word. Select the text to change the letters. In the example, choose Replace photo to use your own file or a photo from the library.', ['Try a photo inside text','/?example=type']],
      ['How do I mix two photos?', 'Choose the plus sign in Layers to place a file or another photo from your library. Drag the corners to scale it and the round handle to rotate. Choose a blend mode and lower Opacity. Add an adjustment layer above both photos to change brightness, contrast or saturation together.'],
      ['How do I group layers?', 'Press Cmd or Ctrl with G, choose the first and last layer, then create the group. Click its name to move, rotate or scale the group, add a rectangle or ellipse mask, or change opacity and blending. An adjustment inside a group only affects layers below it in that group. Use Mask adjustment to limit the change to part of the picture.'],
      ['Can I draw over the image?', 'Press P to paint on a transparent layer. Pick a color with the eyedropper, choose a brush size and set the opacity. Hold Alt while painting to erase. You can hide or move the drawing and change its opacity independently.'],
      ['How do I erase part of a word?', 'Select the text layer and choose Erase under the text box, or press E. Brush over the letters to hide them. Choose Restore to paint them back in. To remove lettering already in a photo, press L, draw a lasso around a small area and choose Heal selection.'],
      ['How do I resize the eraser?', 'Choose Erase, Mask or Paint. Hold Alt or Option and scroll over the canvas to change the diameter. On touchscreens use Size. With other tools, Alt or Option plus scroll zooms around the pointer.'],
      ['How do I edit several titles together?', 'Select a text layer and choose Smart Text below the text box, then Duplicate linked. Drag the copy into position. Changes to words and typography appear in all linked copies. Each copy has a separate position and mask. Choose Unlink to edit one copy independently.'],
      ['Can I export a PSD?', 'In Compose, choose Project → Export layered PSD. Visible layers become 8-bit sRGB pixel layers. Each group and clipping pair becomes a single layer, text becomes pixels and adjustments merge with their backdrop. Save a composition too if you want to revise those edits.'],
      ['How do I keep the layers editable?', 'Choose Project → Save composition. A .svelo-compose file includes the current layers, masks, hidden pixels and placed images. It may contain embedded photo metadata. Undo history lasts for this session. Back up the original Develop project separately. Removing a photo from the library also removes its local composition.'],
      ['How do I export a cutout or a finished design?', 'Select your cutout and choose Export, then Selected layer only. For a photo inside letters, choose Clipping pair only. Keep Visible layers for the entire design. PNG preserves transparency. JPEG uses a solid background. Send to Develop adds a flattened copy to your library. For supported stacks, choose PNG 16-bit for linear blending in sRGB or Display P3. Use Compare linear preview to check how the blend differs from the 8-bit stage.'],
      ['Which fonts can I use?', 'Select a text layer and open Typeface. Try Oswald for narrow titles, Nunito for rounded letters or Caveat for handwriting. Svelo loads each of the eight additional variable fonts when you choose it or open a project that uses it. System fonts can vary across devices.']
    ]
  },
  {
    path:'/guide/offline/',name:'Offline and storage',title:'Install Svelo, edit offline and back up photos | Svelo',
    heading:'Take the studio offline',
    description:'Install Svelo, save the RAW tools for offline use, open local folders and back up your browser library before switching devices or domains.',
    intro:'Svelo can work offline once you save the editor on this device. Before a trip, download the tools, close every Svelo tab and reopen one photo with the connection turned off.',
    image:'library',alt:'Svelo photo library with image selections, ratings and export controls',
    caption:'A local library in Svelo',demo:['Open the editor','/'],
    answers:[
      ['How do I install Svelo?', 'Open Studio settings and choose Install Svelo if available. You can also look for Install app in the browser menu or Add to Home Screen in the Share menu. The editor needs WebGL 2 and WebAssembly. Installation options vary by browser.'],
      ['What works without an internet connection?', 'While online, open Studio settings → Offline editing → Save offline. Wait for Ready offline in the window you plan to use. The download is about 50 MB and includes the editor, RAW decoders, masks, fonts, the Generate model, sample photos and interactive examples. The web guides and separate portrait comparison need a connection. Close all Svelo windows and reopen to apply a pending update.'],
      ['Are my photos uploaded?', 'Svelo processes imported photos on your device. Your browser requests the app, models and samples from the host. It stores library copies and edits locally in IndexedDB. There is no account or cloud sync. A different domain, browser profile or device has a separate library.'],
      ['How do I import and export a folder?', 'Choose Open folder on the welcome screen or press B in the editor. Review the files, including subfolders, and import your selection as an album. Press B to switch albums or return to My photos. Svelo remembers the album in this browser. On supported browsers, Rescan finds new photos in the same tab. For export, choose a folder under Destination and grant write access separately. Use Select files and downloads or a ZIP if the folder picker is unavailable.'],
      ['Can my browser clear the library?', 'Yes. Open Projects → Browser storage to see the space estimate and request persistent storage. Your browser decides whether to grant it. Clearing site data still removes the library, recovery points and offline files. Save independent copies before switching sites or clearing data.'],
      ['Which backup should I keep?', 'Save project makes a .svelo file with one original and its Develop history. A .svelo-sidecar needs the matching original. A .svelo-shoot needs the original files for the selection. Keep external DCP profiles with them. Use Save composition in Compose to keep layers in a separate .svelo-compose file. To share the finished photo alone, use Export.']
    ]
  }
]
