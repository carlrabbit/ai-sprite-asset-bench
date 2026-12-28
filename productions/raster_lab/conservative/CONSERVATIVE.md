# M0028-A3: conservative rasterization feasibility

Experimental investigation. Nothing here is adopted: no production profile, schema, composition rule,
renderer default or published package changed, and no consumer has verified anything.

## Recommendation

**Do not adopt conservative rasterization, alone or as a hybrid. Keep lattice-compatible projection
(the A2 direction) as the candidate for grid-connected terrain.**

- It does what it promises: sprites placed at rounded positions no longer leave holes, for any
  placement (2.7-4.9 holes per 1000 covered pixels become 0).
- The price is larger than the gain. Silhouettes grow (about 18-24 extra pixels per 1000 against
  about 3-4), and small openings close: at grid-aligned placements 57-92 % of the background pixels
  enclosed in the reference are filled (point sampling: 0-3 % at phase zero, about 13 % at random phases).
- With the existing composition rule it also selects more wrong surfaces. A one-bit "boundary only"
  channel brings that back to the point-sampled level, not below it, and needs a new channel and a
  new rule. It does not repair silhouettes or openings.
- On top of a lattice profile it makes connected terrain worse (tf50, native tiles and cliffs:
  0.00 differing pixels per 1000 point-sampled, 7.9 conservative with the class channel).

Neither approach makes arbitrary placement exact. Conservative coverage makes it hole-free; lattice
profiles make grid-aligned placement (near) exact and leave off-grid objects at point-sampled
quality. For mixed heights A2's hv05 remains the lattice option.

## Semantics (A3-01)

A pixel is the closed square `[i, i+1] x [j, j+1]` on the common screen lattice. A front-facing
triangle covers it when their intersection has positive area (`> 5e-4 px²`); touching along an edge
or at a corner does not count, and back-facing or edge-on triangles never do. A centre counts as
inside with a tolerance of `1e-3` px. This is geometry coverage: not image dilation, not alpha
thresholding, not MSAA, and no geometry is inflated or depth-biased.

| Mode | Where the pixel is sampled | Ties |
| --- | --- | --- |
| `centre` | the centre, point sampling (production) | later draw wins equal depth |
| `cp` | the centre if covered, else the closest point of the covered area to it | within one asset a centre hit beats a boundary-only hit, then depth |
| `near` | the nearest-depth vertex of the covered area | depth |

Colour, surface identity and depth are all taken from the one winning sample, so they stay coherent.
Off-centre samples are moved 1/64 towards the covered area's centroid so that they lie inside the
face. Alpha stays binary and depth stays RG16 `[-16, 16]`, larger nearer.

**Why coverage alone cannot guarantee visibility.** A pixel can now contain several surfaces that do
not all cover its centre. One stored sample represents one of them, with one depth, at a position the
compositor does not know. A boundary-only sample of a near edge then competes with a centre sample of
the surface the reference actually shows. Rounding a sprite to whole pixels has already moved its
true sub-pixel position, which no per-pixel sample can restore. `near` shows the effect most
strongly: it prefers whatever corner reaches closest, and roughly triples wrong surfaces.

The executable definition is [`semantics.ts`](semantics.ts) (CPU, double precision) with tests in
`tests/unit/m0028-conservative.test.ts`, including the property that a conservative sprite placed at
its rounded position covers every screen pixel whose centre the true geometry covers.

## Native feasibility

WebGL exposes no conservative-rasterization extension (not probed at runtime), so
[`native.ts`](native.ts) emulates it in a disposable editor: each face triangle is drawn as its
screen bounding box, and the fragment shader clips the real triangle to its own pixel and writes the
sample's depth. It uses the realized native scene, the cube world matrices, the production lighting
fragment shader and detail textures. The product source is unchanged; [`build.ts`](build.ts) builds a
separate plugin bundle into a temporary directory.

| Check | Result |
| --- | --- |
| Lab point sampling vs production packages, base | 6 coverage, 167 colour, 7 depth differences in 433,912 pixels |
| same, tf50 | 6 / 114 / 11 in 491,792 |
| same, hv05 | 621 / 1551 / 22 in 430,635; on the controlled parts all 322 coverage differences have the pixel centre exactly on a projected edge |
| Native vs CPU conservative coverage (`cp`, `near`; base, tf50, hv05, 17° yaw) | identical on controlled parts (0 pixels on either side only) |
| same, depth beyond 5 mm / class bit | at most 7 pixels per variant / 0 (`cp`), 523 boundary bits (`near`) |
| Repeat capture of 45 real and combined assets (1,744 files) | byte-identical |

Limits: only colour, depth and the class bit are produced. Surface identity, recolour masks and
animation were not implemented. Yaw was checked for CPU/native agreement, not in composites. A
hardware conservative path was not available or tested, and GPU memory was not measured.

One failure mode is worth keeping: with one draw call per face the combined scene (7,821 cubes) lost
the graphics context and read back **blank without an error**. Faces are now batched by material and
a lost context or an empty view fails the capture.

## Results (A3-02)

Rates are per 1000 reference-covered pixels. "Ordinary" reference means the combined geometry
point-sampled at the same phase; each conservative variant was also compared with the conservative
combined reference (`native.json`, `sweep.json`), which does not change the conclusions. `class` is
the composer that lets a centre-covered sample beat a boundary-only one before depth.

### Controlled sweep (CPU reference, 16 random trials per scene)

Scenes: A2's, plus close non-intersecting surfaces, narrow slots, rotated faces and near-corner
versus far-centre cases. `aligned` moves the scene by a random phase; `arbitrary` also moves every
part by up to 30 cm (negative and positive origins); `registered` is phase zero.

| placement / variant | holes | excess | wrong surface | openings filled |
| --- | --- | --- | --- | --- |
| registered base | 1.09 | 2.60 | 7.72 | 3 % |
| registered tf50 | 0.30 | 0.49 | 2.62 | 0 % |
| registered base `cp` / `cp-class` | 0 / 0 | 21.9 / 21.9 | 7.77 / 7.88 | 71 % |
| registered tf50 `cp` / `cp-class` | 0 / 0 | 18.5 / 18.5 | 5.34 / 2.62 | 69 % |
| aligned base | 3.60 | 3.53 | 9.78 | 13 % |
| aligned base `cp` / `near` / `cp-class` | 0 | 20.4 | 10.4 / 30.5 / 10.0 | 70 % |
| arbitrary base | 4.68 | 4.13 | 11.6 | 11 % |
| arbitrary tf50 | 4.14 | 3.72 | 10.3 | 7 % |
| arbitrary hv05 | 3.73 | 4.42 | 10.6 | 12 % |
| arbitrary base `cp` / `near` / `cp-class` | 0 | 23.9 | 17.0 / 37.4 / 12.0 | 44 % |
| arbitrary tf50 `cp-class` | 0 | 20.9 | 10.5 | 36 % |

- **Surface identity** is the physical plane and facing, so coplanar neighbouring tops are one surface.
- **Worst single trial** (wrong + holes + excess): arbitrary placement 59-69 point-sampled, 96-154
  conservative.
- **Draw order**: reversing it changes no pixel, except exact ties under hv05 (80 pixels aligned).
  Camera moves by whole pixels are invariant by construction; fractional ones are the phase trials.
- **Depth**: about half of all pixels differ by more than 1 cm in every variant at random phases.
  This is the rounding of the sprite position while the depth datum keeps the exact origin: taking
  the datum from the rounded position lowers it to about 12 %. Median error is about 1.2 cm; the
  99th percentile and maximum are dominated by silhouette depth steps and do not separate the
  variants.
- **Common sampling offset** on hv05 (the control): removes the exact ties, moves the other figures
  in both directions, and natively worsens connected tiles and cliffs (0.14 to 2.97 differing). Not a fix.

### Native content

`differing` counts colour differences, including one-texel shifts of textured faces; `gross` is what a
one-pixel displacement cannot explain. Textured scenes have no surface identity: these are RGB and
depth comparisons only.

| scenes | variant | holes | excess | differing | gross | depth >10 cm |
| --- | --- | --- | --- | --- | --- | --- |
| tiles + cliffs | base | 0.21 | 2.16 | 141 | 5.0 | 1.65 |
| | base `cp-class` | 0 | 10.2 | 149 | 5.4 | 1.64 |
| | tf50 | 0 | 0 | 0.00 | 0.00 | 0 |
| | tf50 `cp-class` | 0 | 7.7 | 7.9 | 0.29 | 0.01 |
| | hv05 / `cp-class` | 0 / 0 | 0 / 7.6 | 0.14 / 12.5 | 0.14 / 3.0 | 0 / 0.02 |
| whole Hii scene | base | 0.30 | 1.92 | 156 | 9.2 | 9.4 |
| | base `cp` / `near` / `cp-class` | 0 | 8.8 | 174 / 422 / 163 | 9.6 / 33 / 9.7 | 15 / 29 / 9.5 |
| | tf50 / `cp-class` | 0.30 / 0 | 0.74 / 7.0 | 31.5 / 37.8 | 4.3 / 4.7 | 7.3 / 7.4 |
| | hv05 / `cp-class` | 0.46 / 0 | 0.61 / 6.9 | 41.4 / 50.9 | 5.6 / 7.7 | 8.4 / 8.5 |

On the thin and open scenes the base profile trades 22-29 holes for 460-470 excess pixels; tf50 and
hv05 point-sampled have few or none of either, and conservative adds 414-448 excess.

**Materiality.** No percentage threshold is applied. A one-pixel outline on every object edge and
closed slots are visible at native scale on thin geometry, whereas the holes it removes are absent
already on grid-connected lattice terrain. The crops mark holes magenta, excess white, wrong-sample
selection yellow, other colour differences cyan and depth-only differences orange.

## Composition and cost (A3-03)

**Existing schema 3 and compositing rule.** Conservative colour and depth are valid schema 3 packages
and were composed with the unchanged rule (round the position, larger depth wins, first wins ties;
reproduced in the analysis script, `productions/landscape/compose.ts` itself was not modified). That
is the `cp` row: hole-free, with more wrong surfaces (arbitrary 11.6 to 17.0).

**Minimal addition tried.** One bit per pixel, "covered only at the boundary". Priority: a
centre-covered sample beats a boundary-only sample regardless of depth, then depth decides. It
restores wrong surfaces to the point-sampled level, so in effect it is ordinary composition plus
conservative fill of pixels no sprite covers at the centre. It would be a new production channel and
consumer rule, and is a diagnostic here, not a proposal. No screen-space filling, dilation or map
editing was used.

| 29 Hii asset packages | covered pixels | colour + depth bytes | class bytes | capture median |
| --- | --- | --- | --- | --- |
| production base | 206,088 | 436,484 | - | not measured |
| lab point sampling | 206,094 | 432,218 | 14,156 | 36 ms |
| lab `cp` | 211,905 (+2.8 %) | 445,381 | 17,100 (+3.8 % of images) | 29 ms |
| lab `tf50-cp` / `hv05-cp` | 238,503 / 205,905 | 386,263 / 338,052 | 18,686 / 16,742 | 16 / 19 ms |

Sprite dimensions are those of the profile; conservative coverage adds edge pixels within them or one
pixel around them. 2.7 % of covered pixels are boundary-only, and the class rule costs one extra read
and compare per sprite pixel. The 134 assets in their variants (up to 13 each) took 683 s end to end, one run, on the
owner's Windows 11 machine (Blockbench 5.2.4, Bun 1.4.5); single samples per asset, so the capture
medians are indicative only and production time was not compared like for like. The JavaScript heap
reading was a constant 44.7 MB and is not informative.

## Not established

- Whether a consumer can or wants to carry the class channel; no consumer was involved.
- Conservative coverage for selected assets only (for example opaque ground slabs) was not tested.
- Perceptual judgement of the crops is left to planner and owner review.

## Regenerating

`<lab>` is the directory of A2's lab packages (`RASTER-COMPOSITION.md`); output directories must be new.

```powershell
bun productions/raster_lab/conservative/capture.ts --lab .tmp/lab --out .tmp/cons
```

```powershell
bun productions/raster_lab/conservative/real.ts --lab .tmp/lab --captured .tmp/cons --timings .tmp/cons/timings.json --out .tmp/native_out
```

```powershell
bun productions/raster_lab/conservative/sweep.ts --out .tmp/sweep.json --trials 16
```

A2's measurement had a neighbourhood check that could wrap to the next row. It is corrected; its
frames are padded by two pixels, so differing pixels never reach the border and A2's figures stand.
