# M0028-A4: hv05 adoption of the landscape collection

All 128 M0028 packages were regenerated on the hv05 view and replaced in the shared workspace.
Visual acceptance (REV-01) is open. No consumer has adopted or verified the result.

## View

| | |
| --- | --- |
| Pixels per metre | `22 * Math.SQRT2` = 31.112698372208094 |
| Elevation | `asin(7/11)` = 39.52119635864218 degrees |
| Azimuth | 315 degrees |
| Interval | 0.5 m along X, Y and Z: (+11,-7), (0,-12), (+11,+7) pixels |

Established with the calculator (`docs/PROJECTION.md`): within 32 ± 4 px/m and 35 ± 6 degrees at
azimuth 315 it is the only lattice profile for 0.5 m X, Y and Z intervals
(`projection_search.json`), and
`validate` accepts it within tolerance and proves in integer arithmetic that an exact profile with
these steps exists. Other bounds
give other candidates; the calculator prefers none. The owner selected hv05.
Both pixel components of a horizontal step are odd, so edges through pixel
centres are possible. Source of truth: `view.ts`; production manifests carry both numbers at full
precision.

## Checks before publication

- 128 of 128 native productions; a second full production gave the same 555 files byte for byte.
- Sealing: schema 3, common view, binary matching coverage, closure; covered depth -3.253 .. 4.823 m.
- `equivalence.ts` against the previously published packages: asset identities, components, regions,
  spatial data, lighting, depth range and channels equal; 171 ground maps byte identical; every
  sprite and depth sample inside the projection of the produced bounds; 0 failures.

## Joins against combined native renders

Each scene was produced natively as one asset and compared, pixel by pixel, with the composite of
independently produced packages (`joins.ts`, `joins.json`). `_grid` keeps only the placements on
the 0.5 m interval. `levels` is new: 4 m modules at heights -1 to 1 m around negative coordinates,
with free objects at off-interval positions. `previous` is the collection published before (32 px/m,
35 degrees).

Lattice placements only:

| scene | holes new / previous | excess new / previous | differing new / previous | depth > 10 cm new / previous |
| --- | --- | --- | --- | --- |
| hii_flats_grid | 0 / 29 | 0 / 408 | 57 / 27,624 | 0 / 404 |
| hulopoe_manele_grid | 0 / 16 | 0 / 341 | 18 / 24,540 | 0 / 0 |
| koele_grid | 0 / 37 | 0 / 425 | 73 / 28,684 | 0 / 409 |
| connections | 0 / 113 | 0 / 66 | 4 / 3,850 | 0 / 77 |
| ground_expanse (168 modules) | 0 / 107 | 0 / 647 | 142 / 68,524 | 0 / 0 |
| levels_grid | 0 / 230 | 0 / 176 | 16 / 15,355 | 0 / 57 |

Whole scenes, including objects off the interval:

| scene | off / parts | holes new / previous | excess | differing | depth > 10 cm |
| --- | --- | --- | --- | --- | --- |
| hii_flats | 23 / 61 | 91 / 60 | 122 / 379 | 8,254 / 30,850 | 1,674 / 1,864 |
| hulopoe_manele | 19 / 89 | 302 / 235 | 192 / 539 | 14,350 / 32,703 | 2,843 / 2,443 |
| koele | 9 / 45 | 105 / 81 | 95 / 424 | 4,869 / 30,281 | 1,874 / 1,445 |
| levels | 8 / 20 | 72 / 357 | 132 / 245 | 2,932 / 18,471 | 904 / 1,307 |

- Covered pixel counts differ slightly between the views, so compare magnitudes, not single pixels.
- In the new view almost all remaining differences lie on or next to an off-interval object: 4 to
  142 pixels per scene are clear of them.
- Off-interval objects are **not** improved: Hii, Coast and Koele have somewhat more holes than
  before, and Coast and Koele more depth differences.
- Against A2/A3: the Hii scene gives 0.46 holes, 0.61 excess, 41.4 differing and 8.39 depth per
  1000 covered pixels, the hv05 figures of A3's lab.
- Draw order changed no pixel in any scene.
- The isolated differing pixels of the lattice scenes are colour only. Their cause was not examined;
  A3 found pixel-centre ties under hv05.

## Consumer compatibility

The package contract is unchanged (schema 3, same channels and fields); scale, elevation, sprite
sizes and offsets changed. No reader of these manifests was found in the engine repository
(`carlrabbit/dotnet-ai-first-2d-game-engine` at 92e014d, file tree and code search), so these checks
are **outstanding** for the consumer:

1. Read `profile.pixelsPerUnit` and `profile.elevationDegrees` as doubles from each manifest; no
   32/35 constants, no rounding.
2. Register by projecting the origin with that basis, rounding to the nearest pixel and adding the
   sprite offset; depth is local depth plus `dot(origin, C)`.
3. Keep camera offsets whole pixels.
4. Refuse a set whose packages do not share one view.
5. Adopt only after every package verifies against its `SHA256SUMS`; Drive synchronization of the
   replacement was not verified.

## Limits

One view direction. The interval is a means for reliable joins, not a placement rule. The raster
seam study of A1 (`RASTER-SEAMS.md`) describes the earlier view and was not repeated. Native
captures were checked for blank references; issue #41 itself was not addressed.
