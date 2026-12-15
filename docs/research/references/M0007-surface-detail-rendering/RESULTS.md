# M0007 — Blockbench surface-detail rendering spike: results

Disposable research evidence. **No renderer architecture is selected or recommended here**; the
planner/owner decides from this report. Experimental code is branch-local and must not be merged.

> Follow-up A1 (native Blockbench viewport and embedded model): see [native-viewport/RESULTS.md](native-viewport/RESULTS.md).

## Bottom line (observations)

All three prescribed comparators **worked on the real host** with the prescribed fixture and masks:
for every executed case (K1–K6, 25 prescribed `produce` calls + 1 control) every pixel of the
actual color/alpha/depth rasters matched an independent analytic ray-cast oracle (0 mismatches),
and depth bytes, alpha bytes, crop/offset and native cuboid count were byte-identical to the
same-profile physical baseline. No candidate failed, so there is no negative candidate result to
report; the limitations below are the candidates' real costs/risks, not failures. Negative
controls show the oracle discriminates (below).

## Environment, commands, commit

- Local Windows 11, Blockbench Desktop **5.2.4** (Electron 43.4.0, Chromium 150), host THREE **r129**,
  WebGL2 via ANGLE on **Intel UHD Graphics 620 (D3D11)**, max texture 16384; Bun 1.4.5.
- Baseline: planning commit `bcff0c6` (on main `9f5d114`). Experiment commit: the head of branch
  `planning/M0007-surface-detail-spike` (PR #11).
- Static checks: `bun run typecheck`; `bunx biome check` on touched TS (warnings only: `any` in the
  disposable harness). No aggregate `bun run check`, no unit/infrastructure reruns (per milestone).
- Experiment: `bun run test:integration:blockbench surface-detail-spike` (rebuilds the plugin,
  one owned host launch, graceful shutdown, 0 cleanup failures). Group wall time ≈ 10.7 s.
- Host launches used: 3 (1: fixture rejected my own lit-profile syntax before any experiment;
  2: complete run; 3: final run adding negative controls and a corrected native UV probe).
  `results.json` is from launch 3. Afterwards only lint-level edits were made to the harness
  (removed an unused variable, replaced one `!` assertion, formatting); no behavioural change, not re-run.

## What was built (all inspectable in the PR)

| File | Role |
|---|---|
| `src/plugin/surface-detail-spike.ts` | seam state (`globalThis.__surfaceDetailSpike`, default **off**), integer masks, candidate B's 400×300 RGBA8 generator, GLSL for A/B/C |
| `src/plugin/preview.ts` | shared `renderView`: spike hooks only when seam ≠ off (baseline shader text untouched when off); `SceneCube` gains `part/from/to` |
| `integration/groups/surface-detail-spike.ts` | fixture, independent oracle, K1–K6, controls, native probe, evidence writer |
| `integration/selection.ts`, `integration/groups/index.ts` | one temporary selectable group |

Candidates (all in the existing private WebGLRenderer, color pass before sRGB→linear lighting; depth
shader and pass untouched):

- **A** — GLSL evaluates masks A, B in the existing fragment shader. World position → owner-local via the
  inverse of the evaluated root-bone `matrixWorld` (uniform `dInv`, per instance), `u=floor(100x)`,
  `v=floor(100y)`, +Z front face test (`|z−1|<2 mm` and local normal ≈ +Z).
- **B** — same mapping; CPU builds a transient 480,000-byte `Uint8Array` (400×300 RGBA8, row = V, A=255 =
  modified), `THREE.DataTexture` (Nearest, no mipmaps, no sRGB conversion, `flipY=false`), sampled at
  `((u+.5)/400,(v+.5)/300)`; disposed in `finally`.
- **C** — ordinary color pass, then two ordered re-renders (one per effect, explicit order) of **only the
  wall cuboids' existing geometry/world matrices**: `depthFunc=EqualDepth`, `depthWrite=false`,
  `NoBlending`, `autoClear=false`, `discard` outside the effect mask. `autoClear` restored in `finally`
  before the unchanged depth pass (which keeps its normal clear).
- Target = parts `left_wall`/`right_wall` only; sign, back/side faces and the opening are excluded by
  mesh selection and the front-plane/normal test. Material cache keys include the detail mode, so owner
  transform uniforms never leak between instances.

## Oracle

`integration/groups/surface-detail-spike.ts#oracle` never calls candidate code: it ray-casts the known
boxes (4 wall boxes around the real opening, sign box; internal faces rejected), applies the integer
masks of the seed (`A`, `B`, order), lighting formula (`ambient + Σ I·max(0,n·L)` in linear, ±1 byte
for lit) and quantizes depth `q=floor((d+16)/32·65535+0.5)`. It is used for the **whole raster** of
every compared sprite (an extension of the seed's calibration oracle to all cases): counts of
mismatching pixels, first few mismatches. The seed's 9-cell table is also reproduced exactly
(`results.json#K1points`; wall q 34815, sign q 35635, crack cells (199,257) and (200,258) dark,
(200,257) base).

## Outcomes by discriminator (all three candidates unless noted)

| Discriminator | Result (observed) |
|---|---|
| Whole front calibration raster (400×300, off/A/B/C, order AB) | 0 mismatches each; 32,860 pixels differ from baseline (wall pixels carrying effects) |
| Reverse order (K2) changes overlap color only | 1000 pixels differ from normal order = oracle's overlap count; depth bytes equal; 0 mismatches vs BA oracle |
| True opening uncovered | alpha 0 / RGBA 0 in both channels (oracle) |
| Foreground sign wins in combined depth | sign pixels blue, q 35635; effect A band overlaps the sign region (100×100 px) without painting it |
| Crack crosses the native part boundary (U=200) without restarting | cells (199,257),(200,258) dark, (200,257) base in A, B, C (single instance-local frame; left wall = 3 cuboids, right wall = 1) |
| Back and non-target surfaces unchanged | back sprite color+depth byte-identical to baseline; lit32 oblique side/top faces match oracle |
| Transformed instance (K3, placement (5,0,3), rotation Y 180) | offset [−500,−300], 400×300; color byte-identical to unturned front of the same mode; wall q 28672, sign q 29491 as analytic; max frame-check error 4.4e−16 m |
| Lighting uses modified color (K4 lit32 oblique 45°/30°) | 114×141 px image (16,074 pixels compared); 0 mismatches vs oracle (±1 byte); 1,845 pixels changed vs baseline |
| 1 cm sampling (K5) | exact pixel-center sampling; see below |
| Depth/alpha/crop/native count vs same-mode baseline | all byte-identical in K1–K6; 5 native cuboids in every mode |
| Split partitions (K6, front32) | stable keys `split/wall` (priority 0), `split/sign` (1); offsets [0,−96] (128×96) and [80,−64] (32×32) as analytic; sign sprite byte-identical in all modes; wall changed (4,388 px); test-only depth recomposition = oracle (0 byte mismatches) and = combined-front32 same mode for A and B (0; C compared with oracle only, per schedule) |
| Preview smoke (combined front32, candidate A) | 128×96, offset [0,−96]; decoded PNG bytes equal the one-partition production color |

### Negative controls (the checks discriminate)

| Control | Mismatching pixels vs oracle |
|---|---|
| baseline (no detail) vs oracle with effects | 32,860 |
| A, B, C vs oracle with *wrong* order | 1,000 each |
| A, B, C vs oracle with *no* effects | 32,860 each |
| C with overlay depth test deliberately **AlwaysDepth** (forbidden design) | 10,000 (sign overlap painted ochre/dark; the EqualDepth test is what protects the sign) |

### Sampling at 16/32 px/m (K5; characterized, no filter, pattern not enlarged)

Output equals an ideal pixel-center sampler exactly (0 mismatches). Dark (crack+stripe) pixels: 41 at
16 px/m, 164 at 32 px/m. The 1 cm crack (360 columns) is hit by only **9 pixels at 16 px/m and 36 at
32 px/m** (vs 360 at 100 px/m): it becomes dotted/disconnected — undersampling of the specified
appearance, not missing geometry. The 10 cm stripe survives at gameplay resolutions.

## Costs (exploratory; one workstation, no repetitions; do not extrapolate to GPUs/models)

Per production invocation (`production.elapsedMs`, host already running): baseline 27–187 ms (first
call includes warm-up), A/B/C 31–183 ms, i.e. within noise of baseline except first-use shader
compilation. CPU submission vs completed GPU readback are separated:

| | A | B | C |
|---|---|---|---|
| Color passes per view | 1 | 1 | 3 (1 + 2 overlays) |
| Extra GPU objects | 0 | 1 texture (peak 1 → 0 after), 480,000 raw bytes | 0 |
| CPU generation | – | 11.1 ms first (JIT), then 1.1–6 ms | – |
| Texture upload (`initTexture`+`finish`) | – | 0.2–1.5 ms | – |
| Submit, steady state per call (1–2 views) | 6–14 ms | 7–16 ms | 8–19 ms |
| Submit with first use of a shader variant | 73.8 ms (K1-A), 62.3 ms (K4-A lit) | – | – |
| Readback (completes GPU work) | 1.8–5.4 ms | 1.7–5.7 ms | 1.9–5.4 ms |

The 62–74 ms first-use cost is shader compilation of the *shared* detail program (B and C reuse A's
program after A has run; the lit variant is compiled once per light count). It is therefore charged to
A only because A ran first — it is not an A-specific cost. After warm-up the three modes are
indistinguishable at these scene sizes. Copies for B: one TS array referenced by the DataTexture, no
extra seam copy; the driver-side upload copy is not observable. GPU/native resources after each
render: `renderer.info.memory.textures` 0 before/after (B peak 1), geometries 5 before/after, no
leaked programs; host cleanup failures 0.

## Native Blockbench face/texture feasibility (actual API probe; **not** visual parity)

Performed on a separate realization (`m0007-native-probe`), closed by the scenario. Creating a
`Texture` from the generated B array (rows flipped to image order) as a canvas data URL loaded as
400×300; assigning it to the right wall's `south` face worked (`face.getTexture()` matches; other faces
untouched; one texture added, removed again, face restored). **Observed:** the project UV space is
16×16 regardless of the 400×300 texture, so the right-half interval is `uv=[8,0,16,16]`; the right wall
is one cuboid but the left wall is three, so a continuous region needs per-face UV intervals on every
covered cuboid face. **Not observed:** U/V orientation on screen, mirroring, viewport appearance, or
save/reopen (no screenshots, per scope). **Existing renderer fact (source inspection):** the offscreen
color path uses only authored base colors and ignores native textures, so native texturing alone
does not affect production color.

## Limitations, risks and caveats (observation vs inference)

- Observed: the exact-depth overlay (C) was exact on this host for flat, rotated (Y 180) and oblique
  cases with the stock vertex shader — no `invariant`, no offset. *Inference (not tested):* it relies on
  the base and overlay passes producing bit-identical positions, so any future divergence in either vertex
  path breaks it; unrelated exact-depth ties (e.g. coplanar objects from different owners) are outside the
  fixture and would need explicit ownership/stencil/ID support. A depth-disabled overlay was demonstrated to
  be wrong (control).
- Observed: A hard-codes the two masks in GLSL; B's generator is data driven but bounded by the 1 cm texture
  size (400×300×4 = 480 kB for this 4×3 m region; *inference:* area-proportional for larger regions); C
  evaluates masks per overlay draw. None of the three was generalized beyond this fixture's two effects.
- Observed: front test tolerance 2 mm plus normal test is sufficient here (side/top faces of the oblique view
  unaffected); *inference:* generalizing to bones/poses was not exercised (static root only, as specified).
- Fixture oracle uses the same camera basis module as the product (pure math); depth and color of the
  baseline additionally match the oracle, so the oracle is independent of the candidates but not of that
  convention (as allowed by the seed).
- Single GPU/driver (Intel UHD 620 via ANGLE/D3D11); the render target's depth-buffer precision was not
  queried (I believe r129 allocates 16-bit for this target type, unverified); equality held regardless in all cases.
- Viewport/native-editor appearance of any candidate was not observed (source-only for the editor viewport).

## Deviations from the seed (none changes comparability)

1. One extra `produce` (control: C with AlwaysDepth) → 26 produce + 1 preview call; K5 runs only off/A/B as scheduled.
2. Oracle extended from the calibration raster to full-raster ray casts for every compared sprite.
3. Control runs and a native-probe UV interval (right half of the cell texture) added after the first complete run.
4. Seam placed in `src/plugin/surface-detail-spike.ts`; `SceneCube` gained `part/from/to` for target selection and the frame check.
5. The detail fragment shader hoists the normal computation before `discard` (same lighting math); the baseline
   shader text is used unchanged when the seam is off. No pre-change reference run was made; baseline equals the
   oracle (0 mismatches) in every case.

## Artifacts

`results.json` (structured measurements, mismatch summaries, per-run costs) and `previews/` (actual native
production PNGs, 1:1, no contact sheets): `baseline-calibration-front`, `A/B/C-calibration-front`,
`A/B-front16`, `A-lit32-oblique`, `A-split-wall-front32`, `A-turned100-back`. Transparent pixels (the opening)
render white/checkered in some viewers; they are RGBA 0.
