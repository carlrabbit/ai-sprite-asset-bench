# M0012 Step 1 — Localized appearance and composable authoring

**Status:** research evidence and design proposal, 2026-12-16. Not an operative specification and not
authorization for Step 2. Awaiting the owner decision in [§7](#7-open-owner-decisions).

**Subsequent owner decision (A2, 2026-12-16):** select candidate A localized sampling over native geometry, but remove native procedural appearance baking/inspection/persistence entirely, including optional baking. The original recommendation and open questions below are preserved as research history; §7 items 1–2 are superseded, not pending. A3 subsequently finalized the orientation, diagnostics and partition direction; see the operative milestone and A3 seed. All Step 1 decision questions are closed; retain the original recommendations below as historical evidence. Ordinary native geometry, base materials, rigs, FK/IK, animation and save/reopen remain. See [M0012 A2](../../../milestones/M0012-localized-appearance-and-composition.md). This is not a new experiment or a claim that Step 2 has shipped.

Scope: [milestone](../../../milestones/M0012-localized-appearance-and-composition.md) obligations
INV-01, INV-02 (A1), INV-03, DOC-01 and the [investigation seed](../../../milestones/seeds/M0012-investigation.md).

Labels: **observed** (executed here), **inferred** (from source or types, not executed), **unknown**.

## 1. Summary

| Question | Result |
|---|---|
| Is whole-face allocation required? | No. It is a consequence of the current shared representation (**observed**) |
| Can localized ordered data reproduce the current bake? | Yes, 0 differing cells on the common fixtures (**observed**) |
| Can a localized renderer use the native geometry and follow native pose/IK? | Yes (**observed**), with a limit on layers per face in the probe form |
| Does a localized renderer alone give native inspection and persistence? | No. Bare native projects and `.bbmodel` files carry no detail (**observed**) |
| Recommendation | Localized logical representation with renderer-owned sampling; whole-face native bake becomes an explicit, separate realization step |

## 2. Host, sources and reproduction

Blockbench Desktop 5.2.4, THREE r129, WebGL2 on ANGLE D3D11 (Intel UHD Graphics 620), Windows 11,
Bun 1.4.5. Limits: `MAX_TEXTURE_SIZE` 16384, `MAX_TEXTURE_IMAGE_UNITS` 16,
`MAX_FRAGMENT_UNIFORM_VECTORS` 1024. Product baseline: `9c0bd6d`, planning revision `6447db6`.
Host probes use the owned CDP launch (`integration/host.ts`) with a disposable profile. No product
source was modified.

From the repository root:

```sh
bun run build
bun test ./docs/research/references/M0012-localized-appearance/probe/allocation.probe.test.ts
bun test ./docs/research/references/M0012-localized-appearance/probe/authoring.probe.test.ts
bun test ./docs/research/references/M0012-localized-appearance/probe/parity.probe.test.ts
bun test ./docs/research/references/M0012-localized-appearance/probe/motion.probe.test.ts
bun test ./docs/research/references/M0012-localized-appearance/probe/segmentation.probe.test.ts
```

The first two are host-free. Probes are disposable research code outside the lint and typecheck
scope. They write `results/`; only the JSON records and three images are kept in Git.

## 3. INV-01 — Baseline and localized representation

Fixture (`probe/fixtures.ts`): a 5 × 3 × 0.1 m wall, base `#B0A090`; a 60 × 60 cm coarse region at
10 cm with a fill; a 20 × 30 cm region at 1 cm at U 180 V 120 with an asymmetric F; an overlapping
10 × 10 cm wear region. Both effect orders. Expected colors come from an independent function.

| Stage | Current (observed) | Localized (observed) |
|---|---|---|
| Source effect grids | 36 + 600 + 100 = 736 cells | the same 736 cells |
| Prepared representation | 500 × 300 = 150,000 cells, 600,000 bytes | 736 cells, 2,944 bytes as RGBA8 |
| Transport | 800,000 base64 characters | not designed |
| Same effects on 10 × 6 m | 600,000 cells, 2.4 MB, 3.2 M characters | unchanged |
| GPU / native textures | one 500 × 300 data texture and one native texture | 36 × 30 atlas |

- Full-lattice comparison of the ordered fold against the current bake and against the independent
  oracle: **0 mismatches** at 150,000 and 600,000 cells in both orders (**observed**).
- The representation is the existing per-effect region grid (`prepareEffects`), folded in authored
  order over the base at sample time. Relative (`delta`) marks must stay operations; flattening each
  effect to independent colors would not be equivalent (**inferred** from `effects.ts`).
- Locality is per effect *region*, not per mark: a brick pattern over a whole wall still costs that
  region at its step.
- Cause of the current cost: `prepareAppearance` picks the finest step of any touching effect (1 cm
  when regions are misaligned) and fills a full-face RGBA patch.

## 4. INV-02 — Real-host visualization contrasts

### 4.1 Candidate A: localized sampling over the native geometry

A probe material samples an atlas of region grids by each vertex's asset-frame rest position, in the
native scene, with the product camera math. Unlit and lit, five views, fixtures wall, reversed
order, two-panel seams with an occluder and a rotated instance, and a segmented wall.

- Against the current product preview (native bake): **0 color and 0 coverage differences** in 40
  comparisons; front view against the oracle 0 bad of 150,000 pixels (**observed**).
- Required: the renderer must build its own six draw groups per cube. Untextured native cubes have a
  single group; the product currently gets per-face groups from the native per-face textures.
  Without this only the base color appeared (**observed**).
- Native pose and IK (`contrast.ts#moving_follow`), times out of order: coverage identical;
  color identical except 3 pixels at t = 0.5 that are mark-edge sample ties (mark versus skin).
  Grip-to-handle distance about 5 × 10⁻⁵ while follow is active and 0.30–0.43 when inactive.
  Mark centroids predicted from native `matrixWorld` were within 0.6 px where the face was fully
  visible; partly occluded faces deviate by up to 14 px, as expected for a centroid (**observed**).
- Depth: the probe changes neither geometry nor the depth pass, so production depth should be
  unchanged (**inferred**; candidate A was not run through `produce`).
- Layer limit: with one uniform set per layer, 17, 64 and 150 layers on one face matched a
  single-layer oracle; 220 layers failed with GL error 1282. A layer table in a data texture should
  remove this limit but was **not prototyped**.
- Persistence: a bare saved project has no detail textures (**observed**). A custom
  `ModelProject` property is written to `.bbmodel` and restored while the plugin registers it, and
  is dropped when re-saved without the plugin (**observed**).

### 4.2 Candidate B: native-compatible representations

**Derived cuboid segmentation.** Cuboids cut along region boundaries, each face textured only as
finely as needed.

- Wall: 13 cubes, 5 textures, 630 cells instead of 150,000; saved file 13,927 bytes against 9,071
  for the baked single cube (small fixture: per-cube overhead dominates) (**observed**).
- Product preview identical in all 10 comparisons; `produce` color and coverage identical
  (**observed**).
- `produce` depth is **not bit-exact**: 0 pixels differ in the flat view, 977 oblique and 1,962
  grazing differ by one quantization step of 65,535 (**observed**).
- Native viewport: 166 of 1,112,400 pixels differ, 41 by more than 16 levels (**observed**).
- Under a rig, a split leg matched in color and coverage at rest and posed. The product's
  evaluation re-lays out the cubes it owns from the plan, so a split applied afterwards is undone:
  segmentation would have to be part of the realized native layout (**observed**).
- Coincident surfaces (the fixture's torso and shirt coincide): the focused two-piece split showed no
  difference. An earlier three-piece split with stale relayout showed several thousand differing
  pixels once and was not reproduced; treat depth ties between split and unsplit coincident faces as
  a risk.

**Native meshes.** A `Mesh` with two quads and two textures of different density, parented to a hand
bone, followed the bone and survived save/reopen (**observed**). Replacing cuboids with meshes
changes the realized element type and every consumer of it, with no advantage over segmented cuboids
for these rectangles (**inferred**). Not pursued.

**Stacked textures or nonuniform resolution on one face.** The native face type holds one texture
and one UV rectangle; rejected from the host types (**inferred**, not probed).

### 4.3 Candidate C: hybrid views of the native evaluated scene

**C1, owned overlay canvas** following the native camera and `matrixWorld`:

- Tracked native time changes and returned exactly; canvas removed afterwards (**observed**). The
  probe disposes its GPU objects; release of GPU memory was not measured.
- It does **not** redraw by itself when native time changes. A reliable redraw hook was not
  identified (**unknown**).
- Not persisted: after reopening, it needs localized data from a plugin property or the authoring
  source.
- It is a second view beside the native one, and native screenshots and manual inspection tools
  see the unmarked model.

**C2, overriding native cube materials:** applied to 27 of 27 cubes, survived on 0 after
`Canvas.updateAll`, time change, selection change, face update or project switch. **Rejected**
(**observed**).

| Native pose, baked | Candidate A, offscreen | C1 overlay |
|---|---|---|
| ![native bake](results/native-baked-t07.png) | ![candidate A](results/rig-local-t07.png) | ![overlay](results/overlay-t07.png) |

Native is lit; the two probe views are unlit. The striping on the arms comes from the fixture's
coincident sleeve and skin boxes and appears natively too.

An unrelated native project stayed open and saved throughout; every host run shut down gracefully.

## 5. Comparison and recommended architecture

| | A + explicit bake | Segmented cuboids | A + overlay |
|---|---|---|---|
| Logical and production data local | yes | yes | yes |
| Production geometry and depth unchanged | yes (inferred) | no, ±1 step observed | yes (inferred) |
| Detail in native viewport | after bake | always | second view only |
| Detail persisted in `.bbmodel` | after bake | always | no |
| Native cost | dense, only when baked | local | none |
| New complexity | layer table, own face groups | part-to-cube mapping, naming, rig parenting, tie risk | view lifecycle and redraw |

**Recommended:** candidate A with an explicit native bake.

1. The canonical prepared appearance is the ordered regional layers plus face bindings, with one
   pure reference sample function. Whole-face patches stop being the canonical form.
2. Preview and production sample that data before lighting, with renderer-owned face groups and a
   data-texture layer table. Geometry, depth, partitions and registration are untouched.
3. A native full-face bake is derived from the same data only when native appearance is requested;
   the realization reports whether the project carries it. The dense cost is isolated there.

Segmentation is the alternative if localized detail must always be visible and saved natively.

Not selected: C2 (does not survive), C1 (not persisted, redraw unsolved), meshes (no benefit),
shell-only (excluded by A1, not investigated).

### Proposed Step 2 verification for appearance

The wall, seams and motion fixtures here as pure and host checks: allocation independent of face
size; ordered-fold oracle; `produce` color and depth equal to the baseline for one view set; a layer
count above the uniform limit; bake on request equal to the current textures; save/reopen; release
of renderer textures.

## 6. INV-03 — Proposed Step 2 design

Current behavior below was executed by `probe/authoring.probe.test.ts`
(`results/authoring.json`); proposals are not implemented.

### 6.1 Orientation and supported placement

Observed: placement orientations default to identity in region coordinates, where W is the support
normal. A W 8 × H 12 × D 5 candidate therefore lies down (V 12 > 10, not placed); with `[1,0,0]`
it stands as `[8,5,12]`. Maintained sources write `[1,0,0]` only to keep items upright.

Proposal:

- Name region axes for authoring: `up` = +W, `front` = −V, `right` = +U. Candidate axes are model
  +Y up and +Z front.
- Explicit orientations state where the candidate's axes go:
  `orientations: [{ up: "+w", front: "-v" }]`. Right is `up × front`; parallel or unknown axes are
  an error (`place.orientation-axes`). Order remains preference order. The exact rotation kernel is
  unchanged; quarter-turn tuples may remain as a low-level form.
- Default for a region with `support: true`: `{ up: "+w", front: "-v" }`. It equals `[1,0,0]`.
  With the usual floor region `[3,0,0]` this keeps the component's own up and front, and it composes
  with rotated or rear-facing parents.
- Support regions get the same vocabulary:
  `frame: { up: "+y", front: "+z" }` equals `[3,0,0]`.
- The default is support-relative, not world-upright: on a wall support items stand out from the
  wall; on a ceiling they hang inverted. Authors state side or inverted intent explicitly. Explicit
  orientations are never rotated.
- Regions without support, and operations on them, keep identity.
- `placement.boundary` `face_inward` currently means "region-local +Y points inward", which assumes
  a lying candidate. With the upright default it must mean "front faces inward", or items would
  face outward on the south edge (**inferred** from `QUARTER_Z`).
- Migrate `shop_miniature` and `shelf_display` by removing their `[1,0,0]`.

Checks: the non-cubic candidate upright `[8,5,12]` at W = 0; sideways `[8,12,5]` rejected for the
10 cm V clearance and accepted in a deeper support; rotated and rear-facing parents; parallel axes;
`face_inward` on all four edges with an asymmetric candidate.

### 6.2 Placement explanations

Observed: a 15 cm height deficit, a reservation, a lattice exclusion and ordinary exhaustion all
report the same text, "the support has no further row space that fits". `requireAll` turns the
warning into an error with the same text. In fill mode the report's `capacity` is the placed count.

Proposal: keep selection, order and results; add a structured reason to the placement report, the
diagnostic and the `requireAll` error.

```json
{
  "region": "shop/shelf:compartment_0", "op": "placement.supported_population",
  "requested": 3, "placed": 2, "stop": "no-slot",
  "usableCm": { "u": 20, "v": 10, "w": 15 }, "stepCm": [1, 1, 1],
  "candidates": [{ "use": "model.container.drink_can",
    "orientations": [{ "up": "+w", "front": "-v", "sizeCm": [9, 9, 12], "fit": "slot-blocked" }] }],
  "blockedBy": { "reserved": [], "earlierItems": true }
}
```

- `fit` per candidate and orientation: `too-large` with `deficitCm` per axis; `lattice-excluded`
  (size fits, no snapped start does after insets); `slot-blocked`. The first two are computed from
  dimensions, not from attempts.
- `blockedBy` lists only overlaps actually met: reservation index and box, or earlier items.
  Touching is not an overlap.
- `stop`: `no-candidate`, `no-slot` or `attempts-exhausted`. Never claim a maximum capacity.
- Size is bounded by candidates × orientations + reservations, not by attempted slots.
- Message example: `shrub 30×30×55 in r [65,40,40]: W short by 15 cm`.
- `resolve`/`inspect`, CLI and MCP already carry placements and diagnostics; extend those shapes.

Checks: shrub deficit 15; one reservation and one exact touch; 1 cm inset with 10 cm U step
(one can, at U 10); two cans placed and one unplaced for three requested, warning and `requireAll`
error; identical placements before and after.

### 6.3 Partition composition

Observed today:

| Case (shelf structure 0, contents 1; fridge structure 2, contents 3) | Result |
|---|---|
| Both composed unchanged | error `model.partition-priority` |
| Both mapped to parent `fixtures` 5 and `stock` 9 | error: child priority 0 conflicts with 5 |
| One child collapsed with `partition` | error: its own 0 and 1 conflict |
| Each name mapped to a unique name | accepted |
| Unknown `partitionMap` key | silently ignored |
| Equal priorities, different names | accepted, ordered by name |

Proposal, resolved during `flatten` into the same flat list the renderer consumes today:

- Partition names and priorities are local to the declaring component. They order only that
  component's own groups.
- Per child the composer chooses: keep (default), `partition: "g"` (collapse the whole child), or
  `partitionMap: { local: target }` (unlisted groups are kept). Both together is an error.
- A mapped or collapsed target must be declared by the composer (or be its own default group); its
  priority is authoritative and the child's is discarded.
- A kept group gets the qualified identity `<childKey>/<local>`. All instances of one `place`
  share the place key, so stock does not split into one sprite per item. Repeating a child under
  two keys gives two groups unless mapped together.
- A child that declares no partitions stays in the composer's current group; no new output.
- Concrete priorities: composer-declared groups keep their numbers; kept groups follow, in child
  declaration order, then the child's local priority, then name. The composer may declare a
  qualified name to set its priority.
- Unknown map keys and targets are errors. Mappings apply innermost first, so an outer composer maps
  the names its child exposes. Groups without geometry produce no output, as today.
- Step 2 must choose a readable, collision-free layer encoding for qualified names; `layerName`
  currently hex-encodes non-identifiers and `/` already separates sublayers.

Checks: the table above with the new expected results; nested composition; a placed population
mapped to one group; overlapping equal-depth pieces; unchanged occupied bounds; one native
publication comparison of layer order and depth ties (**not executed** in Step 1).

## 7. Open owner decisions

1. **Native appearance strategy.** (a) Recommended: local data for preview and production, explicit
   native bake. (b) Derived segmented cuboids: always visible and saved natively, at the cost of
   geometry/name differences and ±1 depth steps. (c) Overlay view: not recommended.
2. **If (a), the default of the native bake.** Recommended: realization bakes by default, so today's
   inspection and save/reopen guarantee is unchanged, with an explicit opt-out for production work.
   A default of "no bake" is cheaper, but a manual save would then silently lack detail.
3. **Upright default** for support placement, including the `face_inward` redefinition.
4. **Partition defaults:** kept child groups qualified and ordered after the composer's groups, and
   mapped targets required to be declared. The alternative is merge-by-name as the default.

## 8. Limitations

One host, GPU and driver; small fixtures; no timing or memory measurements of the driver; candidate
A's transport format, layer table, `produce` integration and bake-on-request are not built; the
partition and orientation proposals are unexecuted designs.
