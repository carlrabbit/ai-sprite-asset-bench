# Execution Obligation Ledger — M0026

**Milestone:** docs/milestones/M0026-appearance-compatibility.md
**Updated:** 2026-12-26

| ID | Material outcome | Status | Brief result / blocker |
|---|---|---|---|
| AC-01 | Author optional multiple compatibility set IDs on physical assets and publish per-instance membership without inferring compatibility. | done | `compatibility` on `physicalAsset` (and typed `asset`); manifest `instances[].compatibilitySets`. |
| AC-02 | Preserve usable motion identity and resolved production metadata for matching independent outputs; no fingerprints or generalized compatibility verifier. | done | `target.animationId` kept; new `instances[].clip` for composition and standalone instances. No other descriptors. |
| AC-03 | Correct external profile-source selection for scene and model CLI paths with meaningful diagnostics. | done | Scene route ignored the option; fixed, with CLI regressions (5 of 6 fail without the fix). Review correction: each `--profile-source` reference, not only its file, must provide a profile (`extra.ts#stray` beside `extra.ts#facts` was accepted); regression failed before the fix. Rerun: `check:static` pass (642 unit tests), infrastructure 143 pass, about 231 s. Native evidence reused, not rerun. |
| AC-04 | Resolve and document encoded-depth tie precedence for registered independent and combined production, including cross-package ordering requirements and limitations. | done | Precedence and limits below. Renderer and depth encoding unchanged; project prose is DOC-01. |
| AC-05 | Extend executable humanoid and terrain references with independent production and discriminating decoded artifact checks. | done | Host group `compatibility` (5 scenarios); references in `docs/research/references/M0026-compatibility-review/`. |
| AC-06 | Preserve affected native, CLI, spatial, identity and particle contracts; record verification and factual handoff. | done | Verification below. |
| AC-07 | Publish authored interaction synchronization identities, participant roles, timeline mapping and registration for independently produced participants; verify a coordinated actor/object reference. | done | `animation({ sync })` memberships; `instances[].sync`; reference `productions/interaction_reference/cupboard.ts`. |
| AC-08 | Preserve explicit white-base material recolorability through authoring, library resolution, lowering and realization; enforce neutral grayscale detailing. | done | `material(key, "#FFFFFF", { recolorable: true })` and library `material.tintable_white`; neutral detail enforced. Review correction: material identity, below. |
| AC-09 | Publish optional recolorable-material identity rasters and dictionary with consistent visible-surface selection; verify decoded tinting and affected production contracts. | done | `sprites[].recolorPath` and manifest `recolor` dictionary; decoded tint checked against a painted render. Review correction: material identity, below. |
| AC-10 | Correct source-qualified physical voxel geometry references and verify end-to-end ordinary and recolorable voxel production. | done | Parts now name the evaluated geometry (`src/authoring/lower.ts`); see AC-10 delivery below. |
| REV-01 | Planner technical review. | done | AC-01–10 accepted at 99339adbaa235e614b025b3d791ae971909d4e06. |
| DOC-01 | Planner synchronizes affected project prose and closes/merges on authorization. | done | Sprite production, TypeScript authoring and AUTHORING synchronized; milestone closed; owner authorized merge. |

## Delivered behavior

- **Sets:** optional opaque strings. Blank ids are rejected (`asset.compatibility`); published unique and in code-unit order, `[]` when none. Nothing is resolved, inferred or verified. `resolve` shows `compatibility_sets` when non-empty. Library models selected with `--use` have no authoring field and publish `[]`.
- **Clip:** `instances[].clip` is `{animationId, startSeconds}` or `null`. `animationId` is source-qualified (`workspace/<path>#key`), so producers must use the same workspace-relative source for ids to match.
- **Schema:** still physical schema 3; the two instance fields are additive and always present. Planner accepted additive schema 3.
- **Profile sources:** contribute production declarations only, on both routes (the model route formerly merged every declaration). A repeated source, or one also given as `--source`, is loaded once. New `source.no-profiles` and `source.invalid-profile`; a missing file is `source.missing`.
- **Unknown or ambiguous `--profile`** for `produce` and `preview` is now reported by CLI selection, before an editor starts, as `produce.`/`preview.` `unknown-target`/`ambiguous-target`. Ambiguity is between two sources declaring one local name; the qualified id selects one.

## Amendment delivery (AC-07–09)

### Interaction synchronization

- A motion declares `sync: [{ set, role, startSeconds?, position?, rotationDegrees? }]`. Blank set or role, a negative start and a set listed twice are rejected (`motion.sync`).
- Each instance publishes `sync: [{ setId, role, startSeconds, durationSeconds, loop, position, rotationDegrees }]`, `[]` when the clip declares none. At shared time T the local time is `T - startSeconds`: the first sample holds before 0; after the duration a nonloop clip holds its last sample and a loop repeats.
- **`position` / `rotationDegrees` place a standalone participant's asset origin** in the shared frame. A composition package is already placed by its instances; do not apply them again. A rotated participant needs a profile orientation with that rotation.
- Metadata lives on the animation declaration, so a motion reused under another placement needs its own declaration. Retargeted motions do not inherit it.
- Nothing is verified about contact. The reference actor uses explicit leg reaches instead of the composition-only `plant`, and hand keys at the door's own keys instead of `follow`.
- Evidence (side view, elevation 0, 50 px/m, where the placements are whole pixels): actor at 16 fps and cabinet at 10 fps, composed by the test consumer, equal the coordinated composition at all four compared times. Anchor deviations: actor grip at most 0.98 mm, object handle about 0, hand-to-handle at most 0.02 mm during the pull. The alternative locker (another rig, timing and linear swing), a looping participant and an unrelated set were checked for metadata and timing, not for hand contact.

### Recolorable materials and raster

- Recolorability is a property of a declared material only. A nonwhite base is rejected (`material.recolorable-not-white`). Ordinary white, inline colors and palette entries are never recolorable.
- Detail: an effect whose replacement colors are not all gray is rejected if it is bound to any face of a recolorable box (`appearance.colored-on-recolorable`). This is per effect and face, not per cell: split an effect that colors only the ordinary part of a mixed surface.
- Emission is automatic, with no profile channel: color profiles of a target with recolorable materials publish `recolor/` rasters (rgb24, 0 = do not tint, alpha = color coverage) for partitions containing such material, and `recolor: { encoding, background, materials: [{ id, materialId }] }`. Otherwise `recolor` and every `recolorPath` are null and no file is written. Counts add `recolorFiles`.
- `materialId` is the material's own declaration identity (see the correction below). Package integers (1.., by ascending id) are not stable across packages; resolve them through the dictionary.
- The raster replays the color pass's draw order, so it names the same winner; accepted depth and precedence rules are unchanged.
- Evidence (`tinted.ts`, 60 sprites, animated, two views, two orientations): color, depth and identity bytes equal those of the same figure with ordinary white; tinting 52,399 tintable pixels by linear multiply differs from a painted render by at most 1 level; 24,211 untinted pixels are identical; the strap occludes tintable pixels; tinted detail keeps 43 shades.
- Consumer contract: sRGB to linear, multiply by the linear tint, back to sRGB; alpha and depth unchanged. Baked lighting saturation is not recoverable.

### Review correction: material identity (AC-08, AC-09)

- **Defects:** the published name `tint_<mangled key or library id>` merged a local key with a library id that spelled the same, and each asset redeclared the material under its own source, so one library material had a different identity per source file.
- **Now:** a recolorable material keeps the identity the existing architecture gives its declaration, `<source module>#<key>`: `library/material/tintable_white/material.ts#tintable_white` from every producer, `workspace/<path>#<key>` for a typed material. No new identifier scheme or registry. Ordinary materials are named as before.
- **Declaration scope is the source module**, as for every typed declaration: two `material("cloth", ...)` calls with identical content in one module are one material; different modules are different materials, also inside one asset.
- A material built at run time (no source module, for example inside a model's build function) is declared by the asset as `tint_<key>`, so it is not shared across assets.
- Library identity comes from the library module path, so moving the module or renaming the key changes it.
- Verification: `check:static` pass, 654 unit tests (5 new: local key spelling a library id, two source files sharing a library material, equal local keys and colors, repeated references, voxel geometry); infrastructure 143 pass, about 185 s; native `compatibility` group 441,659 assertions, 61 s, zero cleanup failures. Its tint counts are unchanged; only the published ids differ. Rendering is untouched, so other native groups were not rerun.
- **Found then, fixed under AC-10 (predates this milestone):** publishing a physical asset that contains a voxel geometry block, selected from a source file, fails with `ref.unknown: unknown geometry`. A plain gray asset fails the same way on merge base `90d93d4`. Voxel material identity was therefore tested on geometry evaluation directly.

## Depth precedence

For registered samples (same profile encoding, camera basis, origin and pixel lattice): larger stored depth, then higher layer `priority`, then ascending qualified layer id (`instance/partition`), then the consumer's own instance order (only when two packages have the same layer id). This matches the sprite-production spec and the order the engine reported in issue #35. No depth bias.

Inside one authored partition the renderer's physical visibility decides; there is no semantic precedence there. A combined asset that collapses partitions is therefore a different visibility contract.

### Issue #35, reproduced at the reported settings (32 px/m, 35°, 315°, ±16 m)

2 of 56,027 pixels differ between `escarpment_combined` and the 7 composed modules; coverage is identical.

| Pixel | Stored code | Cause |
|---|---|---|
| (255, -72) | 26233 both | Near tie: `cliff_return` is physically about 0.6 mm (1.2 codes) nearer than `ground`, both store 26233. Combined shows the nearer surface; composition takes `ground` by priority. |
| (154, -8) | 33153 both | Not a precedence matter: only the stair is involved. The pixel center lies on a cube edge and pattern boundary (x = 340.0000 cm, y = 29.998 cm), and the color differs between the two renders. Attributed to rounding under different sprite crops (inferred, not isolated by experiment). |

### Limitations

- One code at ±16 m is about 0.49 mm. Over 89,978 module samples, stored codes equal the ray oracle's in 83,780 and differ by one in 6,191; 5 are two or more codes farther and 2 have no oracle hit (edge pixels). Host-specific.
- **Exactly coincident planes in different partitions need not store equal codes.** On the oblique `slant` fixture (2,720 overlap pixels) 81 store the high-priority box one code nearer and 26 (1%) one code farther, where the lower-priority layer wins despite priority. For a layer that must cover another, author it geometrically proud (the 1 cm lattice is about 20 codes at ±16 m); priority alone is reliable only where codes are equal.
- Within one partition, exactly coincident surfaces resolve by renderer draw order: deterministic for one source and host (repeat productions were byte-identical), but reversing declaration order changed the winner. Color and identity agree.
- No claim for fractional placement, resampling, differing ranges, rotations or other hosts.

## Verification (Windows 11 Pro 10.0.26300, Blockbench 5.2.4, Bun 1.4.5)

- `bun run check:static`: pass; 642 unit tests.
- `bun run test:integration:infrastructure`: 142 pass, about 194 s (includes 6 new profile-source tests, host-free with a nonexistent editor executable).
- `bun run test:integration:blockbench` (all 21 groups, one launch): 168,115 assertions, about 1,058 s, zero cleanup failures; `compatibility` 36 s.
- Humanoid: body, clothing, equipment against combined, 29,014 pixels with no color differences; a dyed clothing variant of the same set keeps coverage, depth and component at every pixel and changes 9,388 colors, all on clothing. Still body and `layered_front` are distinguishable by existing metadata.
- The all-group run rewrote earlier tracked review folders (M0020, M0021, M0025) with new timings and line endings and removed the M0020 PNGs; all were restored unchanged.

Amendment (AC-07–09), run on the implementation commit; the numbers above are the original delivery's:

- `bun run check:static`: pass; 649 unit tests (7 new, including the negative cases).
- `bun run test:integration:infrastructure`: 143 pass, about 195 s.
- `bun run test:integration:blockbench` (all 21 groups): 519,189 assertions, about 1,026 s, zero cleanup failures; `compatibility` 72 s with 7 scenarios.
- **One earlier native run failed:** the editor process exited on its own during `pose` (the third group, which renders nothing), so the remaining groups failed with "browser has been closed". The unchanged rerun passed. Cause not established.
- Regenerated earlier review folders differed in line endings, timings and, in the M0025 A1 performance record, package byte totals (attributed to the added manifest fields; its tracked images were identical). All were restored.
- Review images: `interaction.png`, `tinting.png`; numbers in `evidence.json` under `recolor` and `interaction`.

Reproduce the references: `bun run test:integration:blockbench compatibility`. Reported case alone (create `.tmp/m26` first; repeat with `escarpment_combined`):

```
bun run asset -- produce --workspace . --source productions/terrain_reference/rock/escarpment.ts --asset escarpment_modules --profile-source productions/terrain_reference/rock/consumer-profile.ts --profile consumer --out .tmp/m26/escarpment_modules
```

## Documentation synchronization hints (planner)

- `docs/specs/sprite-production.md`: instance fields `compatibilitySets` and `clip`; consumer instance order as the last tie break; partition-only scope of the precedence; the near-tie, coincident-plane and draw-order limits above.
- `docs/specs/typescript-authoring.md` and `docs/AUTHORING.md`: `physicalAsset({ compatibility })`; `--profile-source` contributes profiles only; `animation({ sync })`; `material(..., { recolorable })` and the neutral detail rule.
- `docs/specs/sprite-production.md` also: `instances[].sync` timing and placement, `recolorPath`, the `recolor` dictionary and the tint contract (schema 3 kept; all additive).
- Issue #35: both items are addressed. Issue #36: compatibility selection, synchronization and material recoloring delivered (AC-07–09).

## Amendment handoff — 2026-12-26

Planner accepted AC-01–09 at 9d232bb0531ce205feab1f315fd8432f82fe6f0b. Owner elected to fix the reported voxel geometry defect within M0026; AC-10 is pending. Prior evidence remains intact. REV-01 and DOC-01 remain pending until amended delivery is reviewed.

## AC-10 delivery — voxel geometry lowering

- **Diagnosis confirmed:** `tests/unit/authoring/voxel-lowering.test.ts` was run before the correction and failed 6 of 6 with `ref.unknown: unknown geometry 'authoring/workspace/...#g<hash>__<key>'`. Lowering dropped the temporary stubs named in `stubIds` but left the appearance parts naming them.
- **Correction:** the existing `stubIds` mapping now also rewrites the geometry of the generated appearance's parts. Lowering emits no sublayers, so only layer parts are mapped. No new declaration form, no renderer or plugin change. Without source qualification both ids are equal, so unqualified authoring is unchanged.
- **Regression coverage (6 tests, through source selection, lowering, compile and plan):** static, articulated, distinct and repeated geometries, three source-qualified assets in one composition, unqualified comparison, occupancy, column origin, bone and partition bindings, typed local, library and inline materials. No stub remains in a bundle.
- **Native (`integration/groups/voxel.ts`, fixtures `tests/fixtures/voxel/assets.ts`):** CLI selection, realize and produce. A gray-only asset publishes no recolor dictionary or file. The tinted asset's color, depth and identity bytes equal its ordinary-white twin. Tinting through the dictionary matches painted twins within 1 channel value, untinted pixels exactly, with equal depth and identity, for a static asset (4 sprites) and a moving composition (80 sprites). Each recolor id lands on a component that declares that material. Evidence: `voxels` in `evidence.json` and `voxels.png` in the M0026 review folder.
- **Verification:** `check:static` pass, 660 unit tests; infrastructure 143 pass, 181 s; native `compatibility` 696,339 assertions, 67 s; native `authoring`, `articulation`, `terrain` 37,938 assertions, 298 s; zero cleanup failures. The terrain run rewrote timing figures in the M0025-A1 review folder, which was restored. Groups without voxel or authored lowering were not rerun.
- **Note:** a voxel geometry's content id covers its material ids, so the same geometry has a different hash with and without source qualification.
- **Documentation sync hints:** no contract or schema change; source-selected physical assets may now use voxel geometry. The "Found, not fixed" bullet under the material identity correction is resolved by this entry.

## Planner closure (2026-12-26)

All obligations accepted. Documentation synchronized and milestone marked done. Owner authorized merge and consumer issue closure. Final implementation evidence reviewed without independent native execution or visual inspection of the voxel reference. No further product changes.
