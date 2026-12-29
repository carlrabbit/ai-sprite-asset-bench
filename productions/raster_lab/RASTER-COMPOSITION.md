# M0028-A2: raster composition investigation

## Recommendation

Re-produce the terrain family on a **pixel lattice**: `pixelsPerUnit = 24√2` (33.9411…),
`elevationDegrees = asin(7/12)` (35.6853…), azimuth 315 unchanged. Connected terrain modules go on
a **0.5 m horizontal grid at one common origin height**. Free objects stay freely placeable.

- A 0.5 m step then projects to exactly 12 x 7 pixels, so every grid origin rounds the same way.
- One term of 12/7 is even, so no module edge passes through a pixel centre.
- The compose rule does not change and the consumer gets no new step.
- Today's look is nearly kept: elevation +0.7°, scale +6 %.

This profile has **no vertical lattice**. If connected modules must also meet across different
origin heights, choose `v10` or `hv05` below instead. That is the one open owner decision.

Nothing was published, replaced or changed in the production contract.

## Required placement lattice

Read from the delivered compositions, not assumed:

- Connected terrain origins are all 1 m apart or a multiple, at `y = 0` (2 m tiles on odd metres,
  4 m modules on even metres).
- Free-standing landforms use other positions (`plateau_200` at ±7.6, embankment, shelves). They
  sit on the ground and join no neighbour.
- Objects on plateaus sit at `y = 1` or `2`. No composition joins two terrain modules across
  different origin heights.
- Module geometry uses 10 cm cells. That is not a placement step.

## Lattice arithmetic (azimuth 315)

For a placement step `g`: `a = g·ppm/√2` (horizontal pixels), `b = a·sin e` (vertical pixels on the
ground), and for a height step `v`, `c = v·ppm·cos e`. All must be integers.

**Exact vertical steps always allow ties.** With equal steps `c² = 2(a² − b²)`. Divide by the common
factor of `a` and `b`. `c²` is even, so `c` is even, so `a² − b²` is even, so reduced `a` and `b`
have the same parity: both odd. An edge of slope `b/a` then passes through pixel centres. The
searches in `tests/unit/m0028-raster-lab.test.ts` agree for unequal steps.

| Key | ppm | Elevation | Horizontal | Vertical | Ties |
|---|---|---|---|---|---|
| base (current) | 32 | 35° | none | none | n/a |
| **tf50** | 24√2 = 33.94 | asin 7/12 = 35.69° | 0.5 m | none | no |
| tf100 | 21√2 = 29.70 | asin 4/7 = 34.85° | 1 m | none | no |
| h05 | 22√2 = 31.11 | asin 6/11 = 33.06° | 0.5 m | none | no |
| h1 | 23√2 = 32.53 | asin 13/23 = 34.42° | 1 m | none | yes |
| hv05 | 22√2 = 31.11 | asin 7/11 = 39.52° | 0.5 m | 0.5 m | yes |
| v10 | 33√2 = 46.67 | asin 17/33 = 31.01° | 1 m | 0.1 m | yes |
| base64 | 64 | 35° | none | none | n/a |

## Method

`scenes.ts`, `plan.ts` and `batch.ts` produce every part, and the same scene as one combined model,
natively for each profile. `measure.ts` composes the parts with the repository rule and compares
every pixel with the combined render, silhouettes included.

- Scenes: flat tiles, 2 cm slabs, real openings, modules meeting at heights 0 / 0.1 / 0.5 / 1 m,
  posts and planks crossing joins, and delivered content (a ground window, the Hii escarpment, the
  whole Hii composition).
- **Coverage** defect: no sprite offered the reference colour. **Selection** defect: one did and
  lost on depth. **Hole** and **excess**: silhouette differences.
- **Gross**: a difference that a one-pixel displacement cannot explain.
- On textured content most coverage differences are a neighbouring texel, not a visible gap.
- The non-lattice flat scenes `base` and `base64` were run at four camera phases. Lattice profiles
  were run at one, because a whole-pixel camera move cannot change a lattice composite.

## Results

Differing pixels per 1000 covered pixels, depth-consistent lift. Gross pixel counts in brackets.

| Profile | Flat, thin, openings | Connected content | Mixed heights | Free objects | Whole Hii |
|---|---|---|---|---|---|
| base | 12.0 (1012) | 140.6 (1029) | 13.0 (382) | 14.9 (493) | 156.1 (1736) |
| **tf50** | 0.00 (0) | 0.00 (1) | 9.7 (88) | 4.3 (0) | 31.5 (957) |
| tf100 | 0.00 (0) | 0.04 (8) | 10.6 (0) | 3.2 (0) | 37.1 (1169) |
| h05 | 0.00 (0) | 0.00 (0) | 4.0 (16) | 2.2 (0) | 44.7 (1011) |
| h1 | 0.09 (7) | 0.07 (17) | 7.3 (70) | 5.3 (9) | 40.4 (1207) |
| hv05 | 0.41 (33) | 0.14 (34) | 3.1 (13) | 4.0 (19) | 41.4 (1117) |
| v10 | 0.14 (21) | 0.06 (22) | 0.09 (6) | 3.4 (9) | 33.7 (1529) |
| base64 | 9.1 (2143) | 86.9 (2470) | 7.9 (702) | 10.4 (826) | 90.6 (2300) |

- **Connected terrain:** tf50 differs in 1 pixel across the ground window and escarpment, against
  33 623 today.
- **Draw order:** reversing it changed no pixel in any run.
- **Mixed heights:** what remains for tf50 and tf100 is within one pixel of an off-lattice sprite.
- **Free objects:** tf50 differs only within one pixel, with no hole, excess or gross pixel.
- **Whole Hii:** 1 of tf50's 7074 differing pixels is more than one pixel from an off-lattice
  sprite. The rest, including all 957 gross pixels, comes from free or overlapping placements.
- **Occlusion** is still decided per pixel from binary-alpha depth. No gross occlusion error appeared
  in the purpose-built object scene. This is a finite sample, not a proof for every position.

## Existing-channel remedies and alternatives

- **Higher resolution (base64):** four times the pixels and the seams remain. Rejected.
- **Depth-consistent placement** (lift a sprite to the depth of the position it was rounded to):
  removes every selection defect in the M0028-A1 sweep (1428 → 0, 448 → 0 on the expanse) but no
  coverage defect. Its effect on the lab's selection counts is mixed. Not sufficient alone; not
  needed with a lattice.
- **Conservative coverage or supplementary surface data:** not prototyped. The lattice removes the
  grid seams without either. Dilated coverage would also widen silhouettes and fill real openings.

## Cost

The 29 packages used by the Hii composition. Time is the sum of reported job times.

| Profile | Sprite pixels | PNG bytes | Production ms |
|---|---|---|---|
| base | 342 729 | 436 484 | 5477 |
| **tf50** | 383 567 (+12 %) | 386 351 | 5473 |
| tf100 | 291 941 | 297 369 | 4661 |
| h05 | 314 682 | 333 962 | 4573 |
| hv05 | 333 703 | 337 040 | 7801 |
| v10 | 683 713 (+99 %) | 765 684 | 5031 |
| base64 | 1 358 132 | 1 112 863 | 4579 |

## Contract and consumer implications

- The validator and native path accept non-integer `pixelsPerUnit`. Manifests carried `ppm` and
  elevation at full double precision, equal to the declared expressions.
- Declare the profile as expressions (`24 * Math.SQRT2`, `asin(7/12)`), never rounded decimals.
- A consumer must read scale and elevation from the manifest, not assume 32 / 35. No consumer code
  was available to verify this.
- Add the camera translation as whole pixels **after** rounding each origin:
  `left = round(project(origin).x) + offset + camera`. Rounding the sum can split a lattice on
  floating-point noise at exact half pixels.
- The result holds at 1:1 or integer display scale.
- Profiles cannot be mixed in one scene. All 128 published packages would be re-produced together,
  and the owner should look at the new scale before that.
- Proposed next step: decide the vertical requirement, adopt the profile in
  `productions/landscape/profiles.ts`, re-produce, re-run this lab, then publish.

## Reproduce

```sh
bun productions/raster_lab/lattice.ts
bun productions/raster_lab/batch.ts --out .tmp/lab --jobs .tmp/lab.json
bun run asset -- batch --file .tmp/lab.json > .tmp/lab.log
bun productions/raster_lab/measure.ts --in .tmp/lab --out .tmp/lab_out --log .tmp/lab.log
```

`.tmp/lab_out` holds `raster_lab.json` (every case), crops (combined, parts, marked: magenta hole,
white excess, yellow selection, cyan coverage) and content sheets.
