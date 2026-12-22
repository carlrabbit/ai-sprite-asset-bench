# Execution Obligation Ledger — M0021

**Milestone:** docs/milestones/M0021-general-rotation.md
**Updated:** 2026-12-22 — complete; planner and owner acceptance
**Product baseline:** 25ede3bbd0aa7dbfcacd9b1ef774ac4d4d406f74

The milestone is authoritative. Planning retains PRE/REV/DOC; executor owns AC. No implementation/tests executed by planner.

| ID | Material outcome | Status | Brief result / blocker |
|---|---|---|---|
| PRE-01 | Owner decisions and source/change-impact investigation recorded. | done | Planner; research against main 25ede3bb; no native execution. |
| PRE-02 | Detailed public semantics, recommended algorithms, reference seeds and credible validation route prepared and reviewed. | done | Planner; seeds/M0021-rotation-design.md; Windows native route documented, current availability assumed/preflight. |
| AC-01 | General rigid component, candidate and region transforms and attachment/articulation frames; existing local geometry and motion semantics preserved. | done | Degrees (`rotation`, R = Rz Ry Rx) replace `quarterTurns` on children and regions; attach and articulation reuse the rigid frames. Unit: tests/unit/authoring/rotation.test.ts; host: static and animated native corners within 2.4e-8 m of a scalar-trig oracle. |
| AC-02 | True transformed occupied bounds, conservative placement footprints, oriented spatial queries and deterministic fit/diagnostics. | done | Occupied extents from actual boxes under composed frames; candidate envelope in footprints; fit, face_inward and explanations take general orientations. Unit: seed AABB, sparse-cell, cancel, pivot, envelope and touching cases. |
| AC-03 | Local grid-aligned detail bindings, shared appearance and valid native realization under arbitrary transforms, with unchanged cell/storage and rendering semantics. | done | Detail bound per part in its local frame (appearance wire 3); incompatible targets are skipped with `appearance.skipped-target`. Unit: co-rotated, signed-axis, noncardinal and fractional cases; host: authored colors across the seam, static and animated. |
| AC-04 | Explicit whole-target production orientations, consistent evaluated color/depth/lighting, root/anchor samples, indexing and publication atomicity. | done | Profile `orientations` sampled from one evaluation per frame for preview and production; manifest schema 2. Host: 24 records / 48 PNGs, anchors within 5e-10 m, color and ray-plane depth samples, preview pixels equal production, depth refusal on the second orientation leaves no package and restores the time. |
| AC-05 | Multi-object static-versus-animated reference fixtures, numerical and real-host validation, and compact visual review evidence. | done | integration/fixtures/rotation_reference.ts, `rotation` host group, contact sheet, APNG and evidence.json. Static vs evaluated sprites: 0 channel and 0 depth-step difference; lit samples exact. |
| AC-06 | Coherent affected TypeScript source/bridge/CLI/MCP, preview/APNG and inspect integration; maintained assets/catalog and executable examples/tests updated. | done | CLI `--orientations`, MCP preview `orientations` and file names, bridge protocol 6, inspect projections per orientation and view, 8 library models and 5 placement manifests migrated; catalog check passes (66 records). |
| REV-01 | Planner technical review and owner visual review, focused correction if needed. | done | Targeted planner source review and owner visual acceptance; simple examples adequate for correctness, limited for complex assemblies. No amendment. MCP defect tracked in #29. |
| DOC-01 | Planner reconciles project prose and milestone/ledger, then closes only on authorization. | done | Current specifications, API, architecture and authoring/review references synchronized; generated embedded references regenerate at build. Planner did not execute build or native tests. Owner authorized closure. |

## Progress and handoff

Begin with AC-01/02 pure transform and spatial resolution, then local detail and production integration; this is a suggested internal order, not approval gates. Keep all independent obligations moving. Record actual executor/environment and checks; if native host unavailable record exact blocker, continue pure work. No persistent host changes. On interruption preserve pending entries and next useful work. On technical handoff provide implementation revision, actual checks/results, review artifact paths, consequential choices and documentation sync hints. Do not mark planner-owned obligations done or close/merge; technical completion awaits review rather than falsely reporting blocked. Full milestone COMPLETE requires every effective obligation done. Retain the tracked ledger through correction and closure.

## Technical handoff (executor, 2026-12-22)

Implementation revision: `fe38fef360e9ebc3a97fe5915e1d766296c723d9`.
Environment: Windows 11 Pro 10.0.26300, Bun 1.4.5, Blockbench Desktop 5.2.4 (Electron 43.4.0), one owned launch per run with a disposable profile. No persistent host changes and no manual GUI interaction.

### Checks and results

- `bun run check:static` (build, typecheck, lint, catalog, unit): pass; 507 unit tests. Two `noExplicitAny` warnings in integration/groups/mcp.ts were there before.
- `bun run test:integration:infrastructure`: 82 pass (109 s). Run before the last integration-only edits; no `src` change since.
- `bun run test:integration:blockbench rotation authoring production preview articulation`: pass on the final code, 208 s.
- `oriented` group (run additionally because matrix-to-Euler changed): pass (124 s).
- `mcp` group (run additionally because the server changed): **fails** in the distribution-server scenario with `source.missing-provenance` for material 'red'. The same failure occurs on the untouched base `6b48b8a`, so it predates this milestone and was not changed. The group stops there, so its later scenarios did not run; MCP preview with orientations is covered by the `rotation` group.

### Review artifacts

docs/research/references/M0021-rotation-review/: contact-sheet.png (static and animated t = 0, 0.5, 1; front and oblique), rotation.apng (animated variant, front, 10 fps), evidence.json.

### Consequential choices

- Matrix entries within 1e-12 of 0 or ±1 become exact; derived coordinates snap to an integer only within max(1e-7 cm, 32 eps |x|). General rotations are otherwise unrounded.
- `matrixToEuler` rewritten in atan2 form without clamping (also used by motion paths).
- `quarterTurns` removed without compatibility. Voxel piece geometry now carries its solid boxes for occupied extents.
- Appearance wire 3: each binding holds ordered {layer, origin, u, v} in part-local cm; layers carry only their grid.
- Manifest schema 2: top-level `orientations`, `orientationIndex` on sprites and samples, files `color|depth/FFFF-OOOO-DDDD-LLLL.png`. Bridge protocol 6 so mismatched builds are refused.
- Preview and MCP/CLI file names carry the orientation only when the profile has more than one.
- The identity orientation renders the native matrices unchanged.

### Limitations

- A target whose frame relative to the region is not a signed-axis turn with a whole-centimeter offset receives no detail (reported per target).
- The standard orientation preview stays the single unrotated rest pose; physical inspection frames stay in authored rest.

### Documentation synchronization hints

- quarterTurns and quarter-turn wording to `rotation` degrees: docs/specs/physical-authoring.md, docs/PHYSICAL-AUTHORING.md, docs/API.md (also check the TypeScript authoring and DSL semantics specs).
- Manifest schema 2, orientation samples and file names: docs/specs/sprite-production.md, docs/MCP.md (states schemaVersion 1), docs/API.md, docs/REVIEW.md.
- Profile `orientations`, preview `orientations` (MCP) and `--orientations` (CLI), inspect output per orientation and view: docs/API.md, docs/MCP.md, docs/AUTHORING.md, docs/MODELING.md.
- Architecture: appearance wire 3, bridge protocol 6, occupied extents.
- The embedded MCP reference topics are generated from these documents and need rebuilding after they change.

