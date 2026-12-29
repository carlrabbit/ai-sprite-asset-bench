# Lattice projection calculator

Finds or checks orthographic profiles (pixels per metre, elevation, azimuth) whose projection puts
chosen placement intervals on whole pixels. Sprites produced separately and placed at multiples of
such an interval are then registered without rounding.

Pure math: no editor, no network. Code: `src/preview/projection.ts`, on the production camera basis
of `src/preview/camera.ts`.

## What it does and does not tell you

One step of `gx` metres along X, `gz` along Z or `v` along +Y projects to (x right, y down)

| step | pixels |
| --- | --- |
| X | `(gx P cos A, gx P sin E sin A)` |
| Z | `(-gz P sin A, gz P sin E cos A)` |
| Y | `(0, -v P cos E)` |

Two different statements are made, and only the first is about the numbers you supply:

- **Compatible (numerical).** Every requested component of the supplied floating point profile, as
  computed in doubles, is within the tolerance (1e-9 px by default, at most 1e-6) of an integer.
- **Exact profile proven (mathematical).** `exactProfileProven` says that a real profile exists,
  at this azimuth, whose steps are *exactly* the reported integers. It is decided in integer
  arithmetic and covers diagonal azimuths, equal horizontal intervals and, with Y, intervals of
  whole micrometres. It does not say that the supplied doubles are that profile (they cannot hold
  `22 * sqrt(2)` exactly), nor that it lies within search bounds. `false` means not proven, not
  disproven.

Both are statements about where origins land. Neither is a statement that rasterization is correct:

- Silhouettes, textured faces and geometry off the lattice are still point sampled.
- Objects placed off the interval are rounded to whole pixels like in any profile. The interval is
  a means for reliable joins, not a placement rule.
- `centreTies` marks a step whose lattice line passes through pixel centres (both reduced pixel
  components odd). An edge lying exactly on it is assigned by the rasterizer's tie rule in each
  sprite on its own. Other edges and phases are not covered by this diagnostic.
- A camera offset must be a whole number of pixels, or nothing stays registered.

Whether a profile composes well for given assets is established by producing and composing them.

**Precision.** Keep the numbers at full precision (compute `22 * Math.SQRT2` and
`Math.asin(7 / 11) * 180 / Math.PI`, do not round them). A value rounded to nine digits already
fails the default tolerance. `maxResidualPx` adds up with distance; `stepsToHalfPixel` states when
it could reach half a pixel. Coordinates themselves carry relative floating point error of 1e-16.

**Representable range.** A request is refused as `unsupported` (an error, never an empty result)
when doubles cannot decide it: a step longer than `tolerance / (8 * 2^-52)` pixels (about 563,000 px
at the default tolerance), a step not longer than twice the tolerance, or a scale or interval so
small (below about 1e-292) that products lose precision. For a search, the largest scale the bounds
allow must be representable; a lower scale bound below what is resolvable is raised, as
`search.bounds` shows.

## Check a profile

```powershell
bun run asset -- projection validate --ppu 31.112698372208094 --elevation 39.52119635864218 --azimuth 315 --step 0.5 --step-vertical 0.5
```

`validation.axes.x|z|y` give the signed `vector`, `integer`, `residual`, `compatible` and
`centreTies`; here the steps are (11, -7), (11, 7) and (0, -12).

## Search

```powershell
bun run asset -- projection search --ppu 32 --ppu-deviation 4 --elevation 35 --elevation-deviation 6 --azimuth 315 --step 0.5 --step-vertical 0.5
```

- `--ppu`, `--elevation`, `--azimuth` are what you would like; each `--*-deviation` is how far from
  it you accept (0 fixes the value). Scale and elevation deviations must be given; azimuth is fixed
  unless `--azimuth-deviation` is given, and may be any angle.
- `--step` sets the X and Z interval; `--step-x`, `--step-z` override it; `--step-vertical` adds Y.
- Bounds are never widened, and the tolerance never applies to them. Bounds reaching outside the
  domain are clipped, and `search.bounds` shows what was searched.
- Search and validation share one rule: a candidate stands for one set of integer steps that
  a profile within the bounds realizes to the tolerance, and every candidate passes `validate`. The
  candidate is the exact solution for those steps when it lies within the bounds; otherwise, for
  example with a fixed value slightly off it, the free values are adjusted and fixed values are
  reported as given.
- The horizontal and vertical integer steps are enumerated over what the bounds allow. Bounds
  needing more than 20 million combinations are refused, not sampled.
- The result says what it establishes:

  | `status` | `complete` | meaning |
  | --- | --- | --- |
  | `found` | `true` | the listed candidates are all there is |
  | `found` | `false` | every candidate is valid; others may exist |
  | `none` | `true` | no profile within the bounds meets the tolerance |
  | `inconclusive` | `false` | nothing found; this is **not** evidence that nothing exists |

  `complete` is `true` only when all three parameters are fixed: the search is then the validation
  of that one profile. With any free parameter the numerical search is never reported complete: its
  integer ranges, rounding, clamping, prefilter (weak near ±90 degrees elevation) and local
  adjustment are not proven to keep every feasible step set. Such a search therefore never answers
  `none`. `complete` is independent of `truncated`, which only reports `--limit`.
- Errors exit with status 2 and are not results: code `usage` for invalid input, `unsupported` for
  a request outside the representable range or the combination limit.
- Candidates are ordered by `score` (root sum of squares of each deviation as a fraction of its
  allowed deviation), then scale, elevation, azimuth. The order is a distance from your wish, not a
  quality judgement. `--limit` (default 20, 0 = all) is disclosed by `total`, `returned` and
  `truncated`.

Results are one JSON document: `{ "ok": true, "search": { ... } }`.

## From TypeScript

`searchProfiles(request)` and `validateProfile(profile, intervals, tolerancePx)` in
`src/preview/projection.ts` return the same facts and throw `ProjectionError` on invalid input and
its subclass `ProjectionUnsupportedError` outside the representable range or the combination limit.
