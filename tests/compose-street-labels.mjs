// Fixed image IDs in compose-street-samples.mjs order. Apply only to paired
// (shifted) scores. Groups overlap and are independent of the dev/test split.
// Reviewed the clean first panel of all 80 paired crops before comparing
// results. Outline the shifted person polygons using the benchmark canvas
// raster (alpha >= 128). Judge the actual hole, excluding its margin, rather
// than the bounding rectangle. Labels describe the crop, not per-class pixels.
//
// Architecture requires a recognizable building surface, door, window,
// shutter, pier, structural frame, fence or railing crossing the hole.
// Pavement, curbs, tracks, vegetation and markings alone do not qualify.
//
// The object group requires a recognizable manufactured item (vehicle, furniture,
// container, equipment, freestanding pole or sign) cut by the hole and
// still partly visible beyond the 3 px margin and 2 px feather. Cross-check
// non-crowd COCO polygons inside the hole and outside that expanded area.
// Use visual review for unannotated fixtures and ambiguous labels. Exclude
// incidental slivers, reflections, people, animals and fully hidden objects.
export const architecture=[
  // dev
  100624,171382,206487,226417,252219,278705,280710,392722,526728,
  // test
  142472,147740,183709,301376,18837,538364,11197,21839,31118,61268,
  69356,82812,133819,169169,172648,193717,226802,287874,313182,319607,
  334371,338624,361103,431876,558213,568439,
]

export const objects=[
  // dev
  128372,138979,171382,206487,226417,233727,252219,278705,280710,303818,
  392722,393226,414510,439593,521141,577932,
  // test
  142472,183709,309391,18837,478721,401862,469246,531036,538364,574702,
  9769,11197,17627,21839,69356,82812,110784,122166,133819,169169,
  172648,177861,193717,277005,287874,293794,303863,306136,319607,338624,
  373353,376625,396338,431876,441553,458325,492937,545219,558213,563604,
  568439,
]
