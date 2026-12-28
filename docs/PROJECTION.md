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

A profile is **lattice compatible** when every requested component is an integer (residual at most
the tolerance, 1e-9 px by default). That is a statement about where origins land. It is **not** a
statement that rasterization is correct:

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
it could reach half a pixel. Coordinates themselves carry relative floating point error of about
1e-16. `evidence` is `integer-identity` when compatibility also holds in exact integer arithmetic
(diagonal azimuth, equal horizontal intervals, whole micrometres), otherwise `numeric`.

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
- Bounds are never widened. Bounds reaching outside the domain are clipped, and `search.bounds`
  shows what was searched.
- The search is exhaustive over the integer pixel steps the bounds allow. Bounds needing more than
  20 million combinations are refused, not sampled.
- `status: "none"` means no profile within the bounds meets the tolerance. Invalid input is an error
  (exit status 2).
- Candidates are ordered by `score` (root sum of squares of each deviation as a fraction of its
  allowed deviation), then scale, elevation, azimuth. The order is a distance from your wish, not a
  quality judgement. `--limit` (default 20, 0 = all) is disclosed by `total`, `returned` and
  `truncated`.

Results are one JSON document: `{ "ok": true, "search": { ... } }`.

## From TypeScript

`searchProfiles(request)` and `validateProfile(profile, intervals, tolerancePx)` in
`src/preview/projection.ts` return the same facts and throw `ProjectionError` on invalid input.
