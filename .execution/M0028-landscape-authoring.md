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
| REV-01 | Planner technical and owner visual review | pending | Evidence at Review/SpriteBench/M0028. |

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
| A1-01 | Appearance continuity and larger composition | pending | |
| A1-02 | Interruption-safe publication recovery | pending | |
| A1-03 | Raster seam characterization | pending | |
