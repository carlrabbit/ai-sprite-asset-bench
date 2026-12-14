# DSL implementation guide (internal)

The language defined by [grammar](specs/dsl-grammar.md) and [semantics](specs/dsl-semantics.md) is implemented as a pure TypeScript subsystem in `src/dsl/`. It has no filesystem, process, Blockbench or global-state dependency: the caller supplies a source snapshot and receives a resolved model or structured diagnostics. `src/dsl/tsconfig.json` restricts the subsystem to `lib: ES2023` with no ambient types, so a host import fails `bun run typecheck`. There is no CLI, editor integration, renderer or motion solver yet.

## Entrypoint

```ts
import { compile, formatDiagnostic } from "./src/dsl";

const result = compile(
  { "geometry.voxel": "...", "worker.voxel": "..." }, // object or Map: path -> text
  { entries: ["worker.voxel"] },
);
if (result.ok) {
  const g = result.model.find("geometry", "geometry.voxel#torso"); // typed lookup by declaration id
  g?.volume?.cells(); // concrete voxels, x fastest, then y, then z
} else {
  for (const d of result.diagnostics) console.error(formatDiagnostic(d));
}
```

- Input is a snapshot copied at call time. Only the entry documents and their explicit import closure are read. Paths are normalized (`a/../b.voxel` equals `b.voxel`); paths that escape the snapshot root are errors.
- `ok: true` returns `model` (deterministic; declaration data is frozen at runtime, and `VoxelVolume` is an encapsulated read-only object, see below) and any warnings; `ok: false` returns diagnostics only. There is never a partial model, and one invalid document in the closure fails the whole request.
- Declaration ids are `"<document path>#<name>"`. `model.get(id)`, `model.find(kind, id)` (undefined on kind mismatch) and `model.ofKind(kind)` access materials, palettes, geometries, rig contracts, rigs, appearances, assets, poses, animations, compositions and production profiles. Their types are in `src/dsl/model.ts`.
- **Read-only contract:** the declarations in the model are plain data that is `Object.freeze`d recursively, so mutation throws in strict code. `VoxelVolume` keeps its cell storage in runtime-private `#` fields, is itself frozen, exposes frozen `size`/`origin`/`physicalSize` and material identities, and returns fresh arrays/maps from `cells()`, `cellKeys()` and `materialCounts()`. Supported operations therefore cannot change the compiler's shared results. This is accidental-mutation protection, not a security boundary, and no general immutability framework is involved; the `readonly` types describe the same contract.
- `VoxelVolume` (`src/dsl/volume.ts`) answers `get(x,y,z)` (material or null), `isOccupied`, `cells()`, `cellBounds` (physical half-open bounds including origin), `occupiedCount`, `materialCounts` and `physicalSize`. Materials are identified by declaration id (inline colors as `rgb:#RRGGBB`), never by symbol.
- Diagnostics carry `severity`, `phase` (`parse`, `resolve`, `evaluate`), a stable `code` (for example `syntax.*`, `ref.unknown`, `geometry.out-of-bounds`), message, source span (document, line, column), declaration and member context, optional `expected`/`actual`, and related locations. Independent errors are collected; failures that merely follow from an earlier failed declaration are suppressed.

## Layout

`scanner.ts` (logical lines, indentation, comments) → `parser.ts` (typed nodes in `syntax.ts`, per-line recovery) → `workspace.ts` (snapshot, imports, name index) → `geometry.ts`, `rigs.ts`, `motion.ts`, `scene.ts`, `production.ts` (resolvers sharing the memoizing `context.ts`) → `index.ts`. `volume.ts` is the dense voxel store and `math.ts` holds the transform helpers.

## Tests

`tests/unit/dsl/` runs with `bun run test:unit`. `example.test.ts` compiles all five documents of [the worked example](examples/articulated-character.md) by extracting them directly from that file, so the example cannot drift from the language, and asserts concrete voxel counts, rig geometry, appearance differences, composition partitions and production views.

## Clarifications made while implementing

- One declaration namespace per document: a name is a material, palette, geometry, rig, etc. exactly once; a reference of the wrong kind is an error.
- Mirror maps source cell `i` to `2p-1-i` and requires `2p` to be an integer; repeat and mirror snapshot the volume first and reject transformed content outside the box instead of clipping; include requires equal density and a full fit and copies occupied cells only.
- Rig `forward` anchors must lie on the root bone; layer `priority`, rig `contract`, part geometry/attach, pose/animation headers and instance `asset` lines are fixed-order first lines. Partition ids are `layer` (direct parts) or `layer/sublayer` (stable across variants); `sublayer` is `null` for the direct partition, and identifiers cannot contain `/`, so a sublayer named `default` is distinct.
- Constraint time intervals are closed, so touching endpoints conflict. Follow/align cycles are detected statically (follow at chain granularity). Composition duration, when not authored, is the latest clip or constraint end.
- Production views: generated directions use integer arithmetic for canonical names (`front`, `right`, ...), otherwise `view_<i>`; elevation lies in [-90, 90].

## Limitations

Volumes are dense `Uint32Array`s, so very large boxes are memory-bound (an unrepresentable or unallocatable box is reported as `geometry.allocation`; there is no fixed size quota). Columns count UTF-16 units. IK and motion are declared and validated, not solved; no frame sampling, camera basis or projection, rendering, depth output or manifest exists. These belong to later milestones.

## Numbers (A1)

Every numeric literal, including the endpoints of time ranges and slice ranges, must convert to a finite number, and an integer-spelled literal must be an exactly representable safe integer (`syntax.number-range` otherwise); decimals stay `number`-typed and are never accepted for integer slots. Repeat counts must be safe integers, and a repeat with a zero offset or an empty source region is a validated no-op that is never iterated.

## Follow dependencies (A1)

A follow constraint depends on another chain's result only when the target anchor can be moved by that chain: it lies in the chain's subtree below the root joint, or on the root bone with a nonzero local offset. An anchor exactly on the chain root's pivot (root bone, zero offset) is not a dependency. The constraint is retained for later evaluation; resolution does not claim runtime feasibility.
