# Execution Obligation Ledger — M0024

Milestone: docs/milestones/M0024-consumer-spatial-production.md

| ID | Material outcome | Status | Brief result / blocker |
|---|---|---|---|
| AC-01 | Preserve qualified component/instance ownership and existing region/material/frame metadata through lowering, composition, realization and private handoff; publish stable package-local identity dictionary and evaluated physical bounds/regions/frames, including inherited skeletal bindings. | delivered | Component paths and regions travel through lowering, declarations and the plan. Manifest has `components`, `regions` and per-time `spatial.samples` (roots, anchors, subtree bounds, region frames/vertices). Regions carried by hinge and IK hand bones verified natively. |
| AC-02 | Produce named union-only binary maps from explicit existing component/region selections in registered metric X/Z grids, with conservative positive-area coverage of actual transformed geometry, independent of camera and render partitions. | delivered | `spatial.maps` with `space: "ground"`. Every cell of three maps × four door times × two orientations equals an independent clipping oracle on hand-written geometry. A1/F1 corrected: no erosion; a positive overlap above the coordinate uncertainty always covers. |
| AC-03 | Publish geometric projected regions/frames and requested conservative sprite-plane binary maps using the production camera and common lattice, including regions outside color crop; no occlusion clipping. | delivered | `visual.regions` and `visual.maps`. The porch map extends below every house color sprite; the wall map contains every visible wall pixel. A1/F1 applies to sprite maps. A1/F2 corrected: projected regions publish `axes`. |
| AC-04 | Optional visible component identity channel per sprite, lossless integer IDs, background zero, same registration, coverage and nearest-surface ownership as color/depth, stable across package samples; no per-component mask explosion. | delivered | Channel `identity`, one PNG per sprite. Coverage equals color per pixel (refused otherwise); coincident surfaces name the component whose color shows, including a detailed material. |
| AC-05 | Unified versioned manifest and output-specific sampling, explicit spatial times independent of visual schedule, evaluate each distinct time once where shared; physical maps not duplicated by view; support spatial-only output and host-free static path where no native evaluation is needed. | delivered | Manifest schema 3. Frame and spatial times merge into one step list. Spatial-only profiles; static target without IK is produced by the CLI without an editor and matches the editor package (maps pixel-identical, numbers within 1e-6). A1/F3 corrected: the schedule bound follows from the manifest size limit. |
| AC-06 | Integrate source-based CLI/native production and batch, discoverable configuration and validation; preserve managed host ownership, private file handoff, no-clobber, manifest-last, truthful failures and existing color/depth/preview/particle behavior. | delivered | Real CLI batch mixing host-free and editor jobs; lazy host start; help notes on `produce`. All existing host groups pass. A1/F3: same refusal (`production.too-large`) on native and host-free routes, before enumeration. |
| AC-07 | Demonstrate furnished building reference with four walls in one partition, separate roof, articulated door, furniture and authored regions; actual published artifacts and numerical verification of spatial/identity/animation contracts. | delivered | `productions/spatial_reference/building.ts`; group `spatial`. |
| AC-08 | Verify independent humanoid body/clothing/equipment productions with shared rig/motion/profile and registered depth composition against combined reference; investigate existing TS configuration/partition mapping for selective production, record findings and fix only demonstrated compatibility gaps within agreed scope. | delivered | `productions/spatial_reference/modular.ts`. Composite of three packages vs the one-partition combined figure: 29 014 pixels, 0 differences. Findings below. |
| AC-09 | Deliver focused pure and actual native/managed CLI regression evidence per seed, with discriminating negative cases, resource and cleanup observations; executable fixtures and machine-readable references maintained. | delivered | See evidence. A1 regressions added; see Amendment A1 results. |
| REV-01 | Planner reviews technical delivery and reference artifacts; owner authorizes closure/merge. | delivered | Planner review accepted A1; owner authorized merge 2026-12-23. |
| DOC-01 | Planner synchronizes specifications, terminology, API/CLI guides, architecture, research and milestone status; implementer supplies factual hints. | delivered | Planner synchronized production contract, API, authoring, terminology, engineering, research and milestone index. |

## Environment

Windows 11 Pro 10.0.26300, Bun 1.4.5, TypeScript 7.0.2, Biome, Blockbench 5.2.4 (Electron 43.4.0, Chromium 150), per-user install. Implemented from accepted revision 5f3e20a; the branch had not advanced. Repository-local `bun install --frozen-lockfile` only.

## Evidence (final tree)

- `bun run check:static`: pass; 566 unit tests, 69 catalog records.
- `bun run test:integration:infrastructure`: 136 pass, 0 fail, 169 s.
- `bun run test:integration:blockbench` (one launch, all 18 groups): pass, 75 101 assertions, 702 s; group `spatial` 145 s (7 scenarios). Graceful shutdown, 0 cleanup failures, no `.tmp/cdp-*` profile left.
- Managed CLI: `spatial` scenario "managed CLI batch mixes host-free and editor jobs" and `tests/integration/infrastructure/spatial-cli.test.ts` (no editor available).
- Oblique yard package (6 frames × 2 orientations × 2 views): 168 color, 168 depth, 168 identity files, 80 maps, 2.08 MB, 12 s native production.
- Negative cases: unknown component/region/instance, spatial time out of domain, existing destination, cancellation, preview of a spatial-only profile, incompatible profile and motion for layering. Each refusal leaves no package.

## Decisions and deviations

- Manifest schema 3, no compatibility shim. `sprites[].identityPath` added.
- Identity is a profile channel; ids are 24-bit (R high, G middle, B low byte), 0 is background. The pass replays the color pass's draw order so ties resolve identically; color and depth are unchanged.
- Spatial geometry uses the planned box under the native world matrix, not the single-precision vertex buffer, so exact cell boundaries stay exact.
- Coverage tolerance: 1e-6 of a cell (ground), 1e-4 pixel (sprite, matching the color crop). Each cuboid or region covers the convex hull of its projection; degenerate projections cover nothing. Ground maps ignore height.
- Selectors are a component (with its subtree) or a region; `instance` is optional. No role selector.
- `views`, `channels`, `elevation`, `pixelsPerUnit`, `fps`, `depthRange` are optional for spatial-only profiles. A profile with views and no `fps` now reports `production.field-missing` instead of `bundle.invalid`.
- Without `spatial.times`, spatial times are the frame times; a static target has only time 0.
- The host-free route skips native appearance-detail preparation, so an appearance error there is not reported by a spatial-only static production.
- A production request naming an unknown profile still needs the editor to report it (unchanged behavior).

## Selective production findings

- `partitionMap` regroups partitions but cannot leave geometry out; no export-time filter exists.
- Ordinary TypeScript configuration is sufficient: keep every component and empty the geometry of other layers. Component paths, bindings and grip anchors then agree across packages.
- One demonstrated gap fixed: the humanoid chest badge effect failed (`appearance.no-target`) on an emptied chest. `ADULT_FRAMES` is now exported.
- Partitions without geometry are not listed as layers.
- A package states no rig-contract id, and derived anchors give each asset its own `rigId`. A consumer checks compatibility from profile, views, orientations, frames and root/anchor samples.

## Observations and limitations

- Planning the 4 m × 3 m house takes about 3 s in the existing voxel planner; the CLI therefore only compiles for the host-free route when a spatial-only profile exists.
- Identity, like color and depth, has no occlusion across render partitions.
- Maps are one PNG per sample; there is no atlas.
- Existing host groups `particles` and `rotation` rewrite tracked files under `docs/research/references/M0020-*` and `M0021-*` on every run; these were restored and are not part of this change.
- Pre-existing failures at the accepted revision, fixed here: a format error in `src/cli/reference-topics.ts` (failed `check:static`), and `reference-cli.test.ts` not listing the `particles` topic.

## Documentation hints (planner-owned)

- `docs/specs/sprite-production.md`, `docs/API.md`: schema 3 (`identity`, `components`, `regions`, `spatial`, `visual`, `identityPath`, `maps/` naming), profile fields `channels: identity` and `spatial`, new result counts (`identityFiles`, `mapFiles`, `spatialSamples`, `components`), `nativeHost: false`, codes `production.map-selection`, `production.map-too-large`, `preview.no-visual-output`.
- `docs/PHYSICAL-AUTHORING.md`, `docs/AUTHORING.md`: authored regions and component paths are now published; region carriers follow component bindings.
- `docs/TERMINOLOGY.md`: component identity, ground map, sprite map, spatial time.
- `docs/ENGINEERING.md`: host group `spatial`.

## Amendment A1 — planner review

Review baseline: 29707e892fc3ef52dd20abc9de174dc252645ab5. Amendment specification commit: c83f226144d92bd34f20f1b0f35e99f2d6b9b251.

F1 conservative coverage (AC-02/03), F2 projected frame orientation (AC-03), F3 representation-derived scheduling limits (AC-05/06) require focused correction and AC-09 evidence. Prior results above are retained as historical evidence. No additional obligation IDs or scope. REV-01 and DOC-01 remain pending.

### Correction results

Applied on top of the amended revision 2451de7.

| Finding | Correction | Regression evidence |
|---|---|---|
| F1 | `raster.ts` no longer shrinks cells or polygons. A coordinate within its uncertainty of a grid line is moved onto the line; the overlap test is then exact. | Analytic cases on ground and sprite projection: `[0.5, 1+1e-8] x [0.2, 0.8]` and its mirror, widths 1e-7 and 4e-8, exact and noisy grid contact, `0.3 / 0.1`, coordinates near 1e7, rotated corners, edge-on including a slanted plane. |
| F2 | `visual.regions[].regions[].axes` holds `x`, `y`, `z`: pixels (right, down) moved by 1 m along each region-local axis, `[0, 0]` when parallel to the view direction, shorter when foreshortened. | Unit test for parallel axes. Native: a `hinge_axis` frame added to the building keeps its origin while its axes match hand-computed values for 6 frames x 2 orientations x 2 views; frames at 0.2, 0.4, 0.6 and 0.8 s have no physical sample. |
| F3 | `MAX_SAMPLES` removed. `checkScheduleSize` refuses from counts alone when the smallest possible entries exceed `MANIFEST_CHAR_LIMIT`; step merging is linear instead of a map plus sort. | Exact boundary and boundary minus one; more than 10 million frames accepted by the arithmetic; `fps: 1e12` refused without enumeration; a schedule at its limit is unchanged. |

Evidence (final tree): `check:static` pass, 577 unit tests; `spatial-cli` and `spatial-production` infrastructure files 6/6; Blockbench group `spatial` 1 launch, 7 scenarios, 1 724 assertions, 130 s, 0 cleanup failures, layered composite still 0 differences in 29 014 pixels. Other groups and infrastructure files were not repeated: no code they exercise changed.

Decisions:

- Coordinate uncertainty is 2e-9 m (lowering rounds to 1e-9, manifests state 1e-9) scaled to lattice units, plus 64 ulp of the coordinate. This replaces the decision above of 1e-6 cell and 1e-4 pixel tolerances.
- Sprite maps no longer use the color crop's 1e-4 pixel snapping, so a map may include a pixel the color crop rounds away.
- `axes` is an added required field; the schema stays 3 because schema 3 is unreleased.
- The host-free route now reports `production.schedule-unrepresentable` by its code instead of `production.failed`.

Remaining limitations:

- Overlap or width at or below the uncertainty counts as contact. A nearly grid-parallel edge amplifies uncertainty by its run over rise.
- If native vertices ever differ from the planned box, spatial geometry falls back to single-precision corners, whose noise exceeds the uncertainty above. This route was not exercised.
- The schedule check is a lower bound. A schedule just under it (about 11 million frames) is still listed in memory before the running manifest budget refuses it.

Documentation hints: `docs/specs/sprite-production.md` and `docs/API.md` need `axes`, the coverage rule above and the schedule bound.

## Closure
All technical obligations accepted; REV-01 and DOC-01 complete. Owner authorized merge. A1 numerical precision, fallback and schedule memory limitations remain documented; no independent native rerun or visual inspection by planner.
