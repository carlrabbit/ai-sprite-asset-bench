# Execution obligation ledger — M0028
Milestone: docs/milestones/M0028-landscape-authoring.md
Delivered 2026-12-28 from planning baseline 00386526. Production source revision
897bc8c5b3adc82ba200688298d4dd231099ea0e. REV-01 is open for the planner and owner.

| ID | Material outcome | Status | Result / blocker |
|---|---|---|---|
| AC-01 | Finished ground and material transitions | done | 12 uniform tiles (2 m and 4 m) and 52 turned transition tiles: straight and corner for five material pairs, inner corner for three. Edge signatures tested; joins inspected in compositions. |
| AC-02 | Geological landforms, compatible joins and elevation connections | done | Escarpment sections, returns, terminations, west-facing and 3 m variants, shelves, embankment, plateaus, boulders, ramp, stairs, path through the escarpment. Joining cross sections and every support face tested against the solids. |
| AC-03 | Constructed terrain and distinct vegetation | done | Road, walk, pads, retaining walls and terrace; dry grass, coastal scrub, dry shrub, dryland tree, palm and shade tree with separate constructions. Artistic acceptance is REV-01. |
| AC-04 | Three representative independent-asset compositions | done | Hii Flats, Hulopoe-Manele and Koele (plus a connections sheet) composed from produced packages by origin and depth; rounded origins, see limitations. |
| AC-05 | Native schema 3 packages and physical metadata | done | 106 packages on the common profile; covered depth -3.459..4.618 m inside [-16, 16]; coverage, references and profile checked per package; component maps and support regions inspected. |
| AC-06 | Authorized publication, digest verification and safe replacement | done | 106 packages (573 files) published and verified through the G: mount; second publish unchanged; disposable-package replacement, rejection and recovery passed. Cloud sync completion not verified. |
| DOC-01 | Maintained inventory, regeneration and textual evidence | done | productions/landscape/INVENTORY.md (generated); commands below. |
| REV-01 | Planner technical and owner visual review | pending | Evidence at Review/SpriteBench/M0028, updated for A1. |

## Implementation facts and deviations
Sources: `productions/landscape/` (kit, ground, landform, constructed, vegetation, catalogue,
profiles, compositions, batch, compose, publish, inventory). No framework, library, vocabulary or
catalog change. The 10 cm `Solid` helper of `productions/terrain_reference/solid.ts` is reused.

- The seed escarpment faced -Z, which the 315° camera cannot see. Faces look toward +Z with the
  plateau toward -Z; ascents rise toward -Z for the same reason.
- Asset origins are at the footprint centre (seed cliff used a corner origin).
- The walk is a 2 m square: 1.6 m paving plus 20 cm grass shoulders, so it fills the ground grid.
- The 10 cm ground surface layer shows its own material on its sides, which makes rounding seams
  much less visible than soil sides did.
- Added for usable joins: `plateau_fill_200`, `cliff_west`, `cliff_tall_a/b`, `stair_paved_100`.
- Turned configurations are separate packages; one camera direction. Optional identity omitted.
- Compositions are assembled from the produced packages by `compose.ts`, not rendered combined.
- Defect found by the new tests and fixed: the lower path treads were cut where they reach past the
  rock face; return-corner support regions extended over empty cells.

## Verification and artifacts
Environment: Windows 11, Bun 1.4.5, Node 26.14.0, Blockbench 5.2.4, owned disposable hosts.

- `bun run check:static`: build, typecheck, lint without warnings, catalog (70 records), 668 unit
  tests pass (baseline 663 plus 5 in tests/unit/m0028-landscape.test.ts).
- Production: 106/106 batch jobs done, 11.77 MB written by production (11.86 MB with receipts and
  provenance); summed per-job production time 15.2 s, maximum 0.76 s; whole command (batch, seal,
  compose) 11 min 59 s wall time. Most of it is per-job source loading and resolution: every job
  builds all assets. Acceptable here, worth splitting the asset module if the kit grows.
- Only the owner's own Blockbench (started 2026-12-14) remained running; it was not touched.
- No native integration suite run: no framework source changed.
- Publication log and review images: Games `Review/SpriteBench/M0028/` with its own SHA256SUMS.
  Packages: Games `Artifacts/Sprites/Shared/Terrain/<id>/`. Terrain/ was empty beforehand and holds
  only these 106 packages afterwards. No sharing or host settings changed.
- Local staging (`.tmp/`, ignored) is disposable.

Regeneration: see "Regeneration" in the inventory.

## Limitations and points for visual review
- Rounded origins can leave isolated 1 px seams between independently produced tiles.
- Ground appearance repeats per module; tree crowns read blocky; the large boulder reads studded;
  palm fronds and the 0.4 m grass are coarse at 32 px/m.
- Support regions are conservative rectangles; ground maps are whole-component footprints.
- Consumer adoption and M063 navigation/perception tests were not performed.

## Planner amendment M0028-A1
Review not accepted pending correction. See docs/milestones/M0028-A1-delivery-correction.md.

| ID | Outcome | Status | Evidence |
|---|---|---|---|
| A1-01 | Appearance continuity and larger composition | done | One field per material with four 2 m phase windows (a b / c d equals the 4 m tile; other adjacencies are seam tolerant, not continuous); two gravel windows; second interiors for three straight transitions; phased cliff and plateau tops and one more plateau block. 28 x 24 m `ground_expanse` with before/after. Visual acceptance is REV-01. |
| A1-02 | Interruption-safe publication recovery | done | Recovery copy is created atomically and verified, restored before any retry, kept until the mounted destination verifies; receipt written last; nothing changes if neither copy verifies. 7 unit tests; mounted demonstration with a real process exit mid-copy on `_m0028_disposable`. |
| A1-03 | Raster seam characterization | done | productions/landscape/RASTER-SEAMS.md. Cause: rounded sprite origins. Shared-lattice control 0 defects; delivered tiles 0 uncovered, exposed side and depth-winner pixels within 1 px of joins. Not fixed; remedies reported. |

### A1 results (2026-12-28)

- Packages: 128 (22 new identities). 111 sealed from `8a91418c10aeea966b77fa868241b9c05f197620`, 17
  unchanged packages retained as published from `897bc8c5`. Two full productions of all 128
  packages gave byte-identical native files.
- Mounted publication: 89 replaced, 22 published, 17 unchanged; 128 packages, 683 files verified, no
  other entries under Terrain; second publish 128 unchanged. Review folder: 29 files, digests verified.
- `bun run check:static`: pass, 677 unit tests, catalog 70 records.
- No framework, library or profile change. Cloud sync completion and M063 behaviour not verified.

### A1 deviations and limitations

- Ground colour features changed to divide 2 m (earth, sand, basalt, grass, soil face), and the
  separate B palettes were removed, so 111 packages changed, including constructed ground and
  vegetation that share the grass finish.
- The field is not periodic: only the a-d block is exactly continuous.
- Four windows per material and one shape per corner transition still repeat over large areas.
- Raster seams remain (A1-03). Surfaces with nothing behind them were not measured.
- The review folder is replaced without a recovery copy (it is regenerable); A1-02 covers packages.
- Package recovery depends on reusing the same `--recovery` directory
  (`.tmp/recovery`); it holds nothing unresolved now.
- Regeneration commands: productions/landscape/INVENTORY.md.

## Planner amendment M0028-A2
Delivery remains open pending raster composition feasibility investigation. See docs/milestones/M0028-A2-raster-composition-investigation.md. Production parameters may change following owner selection; existing published packages must not be replaced during investigation.

| ID | Outcome | Status | Evidence |
|---|---|---|---|
| A2-01 | Correct seam measurement and native references | done | seams.ts tracks top and side candidates separately (baseline selection defects 1428 sweep / 448 expanse; the earlier 2003 / 757 were inflated). productions/raster_lab compares composed parts with native combined renders, silhouettes included. |
| A2-02 | Lattice-compatible profile feasibility | done | Required lattice: 1 m horizontal at one origin height in the delivered compositions. Eight profiles measured natively. Exact vertical steps always allow pixel-centre ties (proof in the report). |
| A2-03 | Alternatives and recommended composition contract | done | productions/raster_lab/RASTER-COMPOSITION.md recommends 24√2 ppm, asin(7/12) elevation, 0.5 m horizontal grid. Not adopted: planner/owner decision. |

### A2 results

- Connected ground and escarpment: 1 differing pixel with the recommended profile, 33 623 today.
- Whole Hii: 156 -> 32 differing pixels per 1000; remaining gross differences come from free or overlapping placements.
- Higher resolution does not remove the seams. Depth-consistent placement removes only selection defects.

### A2 limitations

- The recommended profile has no vertical lattice. Joining terrain across origin heights needs v10 (about twice the pixels) or hv05 (39.5 degree elevation), both with a few tie pixels.
- Finite set of scenes and positions; no proof for arbitrary placement. Conservative coverage and supplementary surface data were not prototyped.
- No consumer code was available to check that it reads scale and elevation from the manifest or adds the camera after rounding.
- Evidence is in Review/SpriteBench/M0028/A2 with its own SHA256SUMS. A later `publish.ts review` replaces the parent folder and would drop it. Cloud sync completion not verified.
- check:static passed (682 tests). No published terrain package or production contract changed.

### A2 proposed next implementation

Owner decides the vertical-join requirement and accepts the look. Then adopt the profile in productions/landscape/profiles.ts, re-produce all 128 packages, re-run the lab and publish.

## Planner amendment M0028-A3
A2 results retained; profile recommendation not adopted. See docs/milestones/M0028-A3-conservative-rasterization.md. Parent delivery and REV-01 remain open. No replacement of published packages or A2 review evidence.

| ID | Outcome | Status |
|---|---|---|
| A3-01 | Geometry-aware conservative raster prototype and coherent sample/depth semantics | done: CPU reference and native emulation agree on coverage |
| A3-02 | Controlled native/reference comparisons, adversarial cases and visual evidence | done |
| A3-03 | Composition contract feasibility, cost and recommendation | done: recommends against conservative rasterization |

### A3 results

- Finding: conservative coverage removes holes for any placement, but grows silhouettes (about 18-24 pixels per 1000), fills 57-92 % of small enclosed openings at grid placements and, with the unchanged composition rule, selects more wrong surfaces. A boundary-only class channel restores surface selection to the point-sampled level only.
- Recommendation: reject conservative rasterization and the conservative hybrid; keep lattice-compatible projection as the candidate for grid-connected terrain. Arbitrary placement stays inexact under every approach examined.
- Report, sources and commands: `productions/raster_lab/conservative/` (`CONSERVATIVE.md`); test `tests/unit/m0028-conservative.test.ts`.
- Evidence: `Review/SpriteBench/M0028/A3/` in the shared Games workspace, verified against its `SHA256SUMS`. A2 evidence verified unchanged. No published package replaced.
- Verification: `check:static` passed (688 unit tests). No file under `src/` changed.

### A3 deviations and limitations

- WebGL conservative rasterization is emulated in a disposable editor (screen bounding boxes, per-pixel triangle clipping); no hardware path was tested.
- Surface identity, recolour and animation outputs are not implemented; yaw was checked for CPU/native agreement only; GPU memory was not measured; timings are single samples.
- The lab renderer differs from production packages in a few pixels (hv05: ties with pixel centres on projected edges).
- One draw call per face lost the graphics context on the combined scene and read back blank without an error; draws are batched and blank captures now fail. All reported native figures come from the corrected renderer.
- The A2 neighbourhood check in `measure.ts` could wrap rows; corrected. Two-pixel frame padding means A2 figures are unaffected.
- No blocker. Outstanding decisions for planner and owner: whether to adopt a lattice profile (tf50 or hv05) or keep the current one; visual review of the crops. M0028 stays open.

## Planner amendment M0028-A4
Owner accepts hv05 and reusable calculator within M0028. A3-01 through A3-03 accepted as negative feasibility; conservative and hybrid rejected. See docs/milestones/M0028-A4-projection-adoption.md. Issue #41 tracks blank native capture separately. REV-01 remains pending.

| ID | Outcome | Status |
|---|---|---|
| A4-01 | Durable projection search and validation module and CLI | done: src/preview/projection.ts, `asset projection`, docs/PROJECTION.md, tests/unit/projection.test.ts |
| A4-02 | Adopt hv05 and regenerate all 128 packages with native validation | done: productions/landscape/PROJECTION-ADOPTION.md |
| A4-03 | Verified publication and preserved review evidence | done: 128 replaced and verified; Review/SpriteBench/M0028/A4 |

### A4 publication transition

Started 2026-12-29: replacing all 128 published packages (32 px/m, 35 deg) with the sealed hv05 stage from c97e1c82. Until the verification below is recorded, the destination may hold both profiles and must not be adopted.

Completed 2026-12-29: publish `{"replaced":128}`; `verify`: 128 packages on the common profile, 683
files, no other entries under Terrain; second publish `{"unchanged":128}`; recovery directory empty.
The destination holds the hv05 view only.

### A4 results

- View: 22*sqrt(2) px/m, asin(7/11) elevation, azimuth 315, 0.5 m lattice; full precision in manifests.
- Source revision of the packages: c97e1c82f8caa48fcb80ad168f08dadfba42f4f6. Two full productions of
  555 files byte identical. Equivalence check: 0 failures (metadata, maps, bounds, depth).
- Native joins: lattice-only scenes have no holes, excess or depth differences over 10 cm (4-142
  isolated colour pixels). Scenes with off-interval objects keep outline defects; holes there are
  somewhat more frequent than in the previous view for Hii, Coast and Koele.
- Verification: `check:static` 699 unit tests; 128 + 24 native batch jobs done. Blockbench 5.2.4,
  Bun 1.4.5, Windows 11, owned disposable hosts.
- Evidence: Review/SpriteBench/M0028/A4 (30 files, SHA256SUMS verified). A2, A3 and earlier review
  files verified unchanged.
- Commands: productions/landscape/INVENTORY.md.

### A4 deviations, compatibility and open items

- New tools: `joins*.ts`, `equivalence.ts`, `view.ts`; `compose.ts` exports its composition rule.
  `publish.ts verify` now also checks the common profile of every destination package.
- The review sheets in the parent review folder still show the 32 px/m delivery; left in place as
  instructed. The A1 seam study was not repeated for the new view.
- Consumer: no manifest reader found in carlrabbit/dotnet-ai-first-2d-game-engine at 92e014d; the
  checks listed in PROJECTION-ADOPTION.md are outstanding. Consumers of the earlier packages must
  drop any 32/35 assumption. Drive cloud sync not verified.
- Isolated lattice-scene pixels: cause not examined.
- Issue #41 not addressed. No blocker. REV-01 pending; M0028 stays open.

## Planner production acceptance — 2026-12-29
Owner authorizes closing the production delivery for consumer use independently of calculator correction. A4-02 and A4-03 accepted on committed technical evidence and reported mounted verification. A4-01 remains open for numerical search/validation consistency, safe integer representability and proof terminology corrections. M0028 and REV-01 remain open; no independent visual acceptance is inferred.

Consumer delivery: 128 packages under Games/Artifacts/Sprites/Shared/Terrain/<id>, package source c97e1c82f8caa48fcb80ad168f08dadfba42f4f6, reviewed implementation 627d8d71ef1ee04e047f37a527c99a365a0ecaa4. Schema 3; P=22*sqrt(2)=31.112698372208094 px/m; elevation=asin(7/11)*180/pi=39.52119635864218 degrees; azimuth 315; 0.5 m XYZ lattice; depth [-16,16] m; unchanged physical metadata and maps. Consumer may adopt after its own digest closure and common-profile verification, including full-precision manifest reading and registration checks. Cloud synchronization not independently verified. Off-lattice placement remains supported but inexact. Review evidence: Review/SpriteBench/M0028/A4. Do not regenerate or replace this accepted collection for calculator-only corrections unless a material production defect is established.

## A4-01 calculator correction — 2026-12-29 (baseline a97c382)

Findings confirmed against the baseline:

- F01: validation accepted pixel error up to the tolerance; search filtered exact solutions with
  separate slacks (1e-9 on bounds, 1e-7 on integer ranges). P=10.0000005, E=0, A=0, 1 m, 1e-6 px
  validated and searched as `none`.
- F02: P=1e17 reported residual 0, P=1e308 a NaN residual, P=1e-300 "compatible".
- F03: `evidence: integer-identity` read as a proof about the supplied doubles.

Corrections (src/preview/projection.ts, docs/PROJECTION.md, tests/unit/projection.test.ts):

- One rule: tolerance applies to pixel residuals only; bounds are strict; one candidate per integer
  step set that an in-bounds profile realizes to the tolerance. Exact solution clamped into bounds,
  then a local min-max solve over free parameters only. Every candidate passes validation.
- Representability: projected lengths limited to tolerance / (8 eps) px; steps not longer than twice
  the tolerance and scales or intervals below 2^-1022/eps refused. Refusals are
  `ProjectionUnsupportedError` ("unsupported:"), distinct from `status: none`. Azimuth is wrapped
  before projection. The 20 million combination guard stays.
- `evidence` replaced by `exactProfileProven` (CLI output field change); the proof now requires
  intervals that are exactly whole micrometres and a nonzero horizontal step.

Evidence: `check:static` 707 unit tests; an ad hoc oracle (16,590 validating near-lattice profiles,
3 interval sets, 5 azimuths, fixed and one-free-parameter searches) found 0 missed step sets and 0
invalid candidates. Four sample searches return the same candidates as the baseline.

Production: unchanged; nothing regenerated or republished. The calculator validates the accepted
P=31.112698372208094, E=39.52119635864218, A=315 (residual 3.6e-15 px, exact profile proven) and
search finds it within 32±4 / 35±6; search reports P as 31.112698372208083 (3 ulp, as at baseline,
derived from the enumerated integers). No production defect found.

Remaining limitations: completeness is numerical (rounding-noise boundary cases or a non-converging
refinement can be missed); the proof covers only diagonal azimuths with equal horizontal intervals;
oracle did not cover two or three free parameters at once beyond the unit tests. The published A4
evidence (projection_search.json, report copy) keeps the earlier field name and wording.

## A4-01 search completeness contract — 2026-12-29 (baseline 449ec1a)

Finding: a search whose refinement did not converge, or that discarded a candidate on the way,
still returned `status: none`, and `found` did not say whether the list was all there is.

Correction (no change to enumeration, refinement, validation or ordering):

- `status` is `found`, `none` or `inconclusive`; new boolean `complete`.
- `complete: true` only when all three deviations are 0. That request is now decided directly by
  `validateProfile`, so `none` is established there and only there.
- With a free parameter: `complete: false`, and no candidate gives `inconclusive`. Not proven safe:
  widened integer ranges, rounding of dependent components, clamp-and-check of horizontal pairs, the
  far-from-an-integer prefilter (weak near ±90 elevation), refinement (iteration cap, trust region,
  dropped flat variables, singular systems).
- CLI: representability and combination-limit refusals now have error code `unsupported` (before:
  `usage`), still exit 2; invalid input stays `usage`. Help and docs/PROJECTION.md updated.

Evidence: `check:static` 711 unit tests. New tests cover the three statuses, completeness, error
codes, CLI serialization and hv05 (full-precision fixed search: found, complete, exact profile
proven; ranged search: found, incomplete). Production untouched.

Remaining limitations: ordinary searches with any free parameter never report completeness or
`none`, even when the space is in fact empty; no enumeration-level proof was attempted.
