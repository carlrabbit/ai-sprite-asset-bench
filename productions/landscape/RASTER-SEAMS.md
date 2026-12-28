# M0028-A1: raster seams between independent ground packages

> Corrected in M0028-A2: the earlier "side wins depth" column also counted side pixels that beat
> another side. Candidates are now tracked separately. The follow-up, including profiles that remove
> these defects, is in `../raster_lab/RASTER-COMPOSITION.md`.

Measured on native packages produced from `8a91418c10aeea966b77fa868241b9c05f197620`. Reproduce with
`seams.ts` (commands in `INVENTORY.md`); figures are in `seams.json`, crops in `seams_crops.png`
and `seams_expanse_marked.png` in the review folder.

## Conclusion

The geometry adjoins exactly and each sprite is correct on its own pixel lattice. The seams come
from placing sprites whose origins fall between pixels at rounded pixel positions. A 2 m step
projects to (45.25, 25.96) px at 32 px/m, camera azimuth 315, elevation 35.

## Geometry

Produced component bounds at the placements used: the four tiles occupy x/z [-2,0] and [0,2], so
they share their edge planes with no gap and no overlap.

## Comparison

`ground_earth_a`..`d` placed as one 4 x 4 m block, against `ground_earth_400`, which is the same
geometry and pattern produced as one tile. Interior pixels only.

| Case | Pixels | Uncovered | Side, no top offered | Side beats an offered top | Depth differs > 5 cm |
|---|---|---|---|---|---|
| Control: same four tiles authored around one shared origin | 8964 | 0 | 0 | 0 | 0 |
| Delivered tiles, 256 sub-pixel positions of the block | 2294303 | 0 | 5948 | 1428 | 0 |
| 14 x 12 tile expanse, its own placement | 391834 | 0 | 1794 | 448 | not compared |

- The control composite equals the combined tile in colour and depth at every examined pixel.
- **Uncovered background:** none. These tiles have 50 cm sides, so something always lies behind a
  missed pixel. Surfaces with nothing behind them were not measured and could show holes.
- **Coverage defect** (cyan): neither tile offers a top pixel, so the front or left side of a
  tile shows. A side pixel is one whose ray crosses y = 0 outside that tile's footprint.
- **Depth-selection defect** (yellow): one tile does offer a top pixel, but the neighbour's side
  pixel wins. Pixel positions are rounded while the depth offset is computed from the exact origin.
- Both kinds lie within 1 px of a join, in dotted lines. In the sweep they are 0.32 % of interior
  pixels, at most 47 per position, and every position had some.
- Colour differs from the combined tile in 11.5 % of sweep pixels. Depth agrees there, which is
  consistent with the surface pattern moving by up to a pixel with rounding; this is not a seam.

## Who is responsible

- **Producer:** geometry, origin registration, per-sprite depth and coverage. All verified above.
- **Consumer:** where sprites land on the pixel grid and how their depths are compared. The figures
  come from this repository's review compositor (`Math.round` of each projected origin). The M063
  engine's compositor was not available, so its behaviour is unknown.
- Neither can remove the exposed pixels alone under the current contract: independently sampled
  coverage does not have to tile.

## Candidate remedies

| Remedy | Owner | Effect | Implication |
|---|---|---|---|
| Move each sprite's depth along the ground plane by the rounding applied to its pixels | Consumer | **Measured:** selection defects 1428 → 0 (sweep), 448 → 0 (expanse). Coverage defects unchanged. | Small compositor change; needs to know the camera basis. Not applied to the review images. |
| Screen-space fill of isolated side pixels from surrounding ground | Consumer | Untested | Can also erase real 1 px ledges; needs a way to tell side from top. |
| Draw continuous ground as geometry or one composed layer, sprites for objects | Consumer | Untested; avoids per-tile sampling | Changes the consumer's rendering architecture. |
| Extra coverage band ("bleed") produced beyond each edge, used only where nothing else covers | Producer and framework | Untested; aimed at exposed pixels | New channel or flag in the package contract and compositor rules. Separate milestone. |
| Produce each tile at several sub-pixel origin phases | Producer and framework | Untested; reduces, cannot remove (the step is irrational) | Camera framing option, manifest change, many more packages. Separate milestone. |

No geometry inflation, depth bias, image dilation or framework change was made.
