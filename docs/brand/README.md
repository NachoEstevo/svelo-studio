# Seta

![The Svelo mark under studio lights and the wordmark on dark and light backgrounds](seta.jpg)

One strip of film curves into an S. The top cut catches a long reflection, the crossing is satin and the lower turn shows the darker underside. Four rectangular lights separate the lacquer from the polished edges. The accent stays Laguna (`#89dfd4`) so controls and selections share a color with the mark.

- Use the [transparent studio render](../../assets/seta.png) at 25–76 CSS pixels. Keep its square bounds. The lettering is DM Sans 740 with −0.053 em tracking. At 24 px, set a 32 px mark and a 7 px gap.
- Use the [optical SVG](../../assets/svelo.svg) in browser tabs. Its two openings are wider and its highlights are simpler so the turns stay visible at 16 px.
- Use the [model](seta.py) for print or close views. The 3D object stays editable with subdivision, thickness and bevel modifiers. The two faces and the cut edges have separate materials.

## Make a master

From the repository root, run Blender 5.2 in the background. The optional path after `--` sets the destination. The default is `output/Seta`. Choose a new folder to keep earlier renders.

```sh
blender --background --factory-startup --python-exit-code 1 --python docs/brand/seta.py
SIZE=192 SAMPLES=96 blender --background --factory-startup --python-exit-code 1 --python docs/brand/seta.py -- output/icon
```

The first command saves a Cycles scene and a 2048 px transparent PNG. The second produces the studio asset at 192 px. Inspect it on both light and dark backgrounds before copying `output/icon/Seta.png` to `assets/seta.png`. Blender is needed only to rebuild the artwork.
