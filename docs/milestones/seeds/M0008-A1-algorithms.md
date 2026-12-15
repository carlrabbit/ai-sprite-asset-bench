# M0008 A1 — Algorithm refinements and executable-style seeds

**Planning amendment A1, 2026-12-15.** Refines the main seed §§3–5; concrete recommended algorithms, not mandated function names or a frozen ABI. Keep agreed capabilities and parameter intent, deterministic bounded behavior, independent geometry, authored semantics. Use one shared physical fit kernel. Test examples in [verification seed](M0008-A1-verification.md) are independent expected outcomes; do not treat pseudocode itself as a test oracle. No new operation families.

## 1. Common integer operations and selection

Coordinates in safe integer cm, local region U,V,W. Box = half-open min,max. Positive extents; all fit calculations in region frame; rotate candidate occupied bounds corners using signed permutation and take componentwise min/max. If caller supplies conservative envelope use union with actual occupied bounds. Touching is permitted: overlap iff for every axis a.min < b.max AND b.min < a.max. A support placement translates the actual rotated minimum to chosen U,V and minimum W to support height, subtracting its nonzero local origin; origin is not the box center. Snap proposed placement minimum to lattice relative to declared region origin (ceil((v-origin)/step)*step+origin; floor analogous, works negative). Account for gap/margins in available domain and reserved bounds, not resize model. Reject nonpositive step, impossible dimensions, unsafe integer operations; empty capacity is useful result. Exclusions check positive volume overlap, not just candidate center. Reserve accepted boxes expanded along relevant spacing axes or equivalently enforce separation via cursor/pitch; avoid applying gaps twice. For boundary edge joins use actual boxes and desired spacing, not duplicate corner positions.

Seed recommended stable xorshift32:
```ts
let state = (seed >>> 0) || 0x6d2b79f5;
function nextU32() {
  state ^= state << 13;
  state ^= state >>> 17;
  state ^= state << 5;
  return state >>>= 0;
}
function unit() { return nextU32() / 4294967296; }
```
For seed 1 first three unsigned outputs: 270369, 67634689, 2647435461. Selection: ordered eligible candidate list; uniform floor(unit*N); weighted first cumulative weight > unit*sum with positive finite sum, zero weights never selected; grouped select once per row/group and reuse selected kind. No hidden draws for rejected geometric orientations. Seed used only when requested. Selection and fit separate but may cooperate: when a selected candidate cannot fit, try remaining eligible alternatives in stable input order at that position, at most once per alternative/orientation; if explicitly requested fixed group kind, no substitution within group. Report exhausted or unplaced requests. Candidate set resolved and filtered before algorithms; do not crawl library. If no eligible candidate, empty result with reason.

## 2. Construction seed: shelf and wall

Shelf contract example: W=120,D=40,H=160 cm, side supports t=2, back t=2, horizontal boards b=4, n=3 usable compartments, top board included. Coordinates X width, Y up, Z depth; back at Z=[0,2). Side panels X=[0,2),[118,120), full Y and Z. Back X=[2,118), full Y, Z=[0,2). Horizontal boards X=[2,118), Z=[2,40); total n+1=4. Available clear height H-(n+1)*b=144, each clear h=48. Board bottoms y=0,52,104,156. Compartments min/max in X/Y/Z:
- [2,4,2]..[118,52,40]
- [2,56,2]..[118,104,40]
- [2,108,2]..[118,156,40]
Each supports on +Y board surface at its min Y; clear size 116×48×38. For uneven remaining height divmod(clear,n) allocate one cm extra to first remainder slots; if explicit board/tier positions, use those instead and validate. No implicit t/count for fixed reusable; shelf_count may be derived descriptive property. All physical pieces disjoint by interval construction. Coarsest permitted grid per piece divides extent/local boundary, use independent translations, e.g. 4 cm boards at 1 cm cell grid; no dense volume for empty compartment. Open-sided/back options only when specified by selected construction. Double-sided composed from two sides with shared divider when desired; no required universal double_sided parameter.

Wall contract: W,H,T with local X,Y domain and full-thickness opening rectangles. Validate positive within bounds, disjoint openings (reject overlaps); collect sorted unique X,Y boundaries including 0 and extents. For each consecutive rectangle test interior center against openings, emit solid only if outside. Coalescing adjacent tiles permitted but no change in occupancy, independent metric grid per solid. Return named opening boxes exactly matching source intervals; frame consumes same dimensions. For W=400,H=300,T=100 and one opening X=[100,200),Y=[100,200), volume=11,000,000 cm³ and opening volume=1,000,000 cm³. Coarse wall may preserve two explicitly authored independent left/right parts with same occupancy. Frame outer 100×100×10, t=10: aperture 80×80, area 3600 cm² and solid volume 36,000 cm³; two sides full height, horizontal pieces between. Enclosure use disjoint panels ordered as in main seed; inner size actual available space, no automatic semantic storage inference.

## 3. Placement traversal and failure semantics

Provide common result {placements, requestedCount or fill, unplacedCount when count requested, capacity/reason when fill exhausted, optional skipped summary}. Stable placement keys from placement operation and output ordinal, not random UUID. Validate finite count/steps; bound loops by finite lattice/attempt count. Preserve input and actual physical extents. Recommended pseudocode (each orientation and alternative finite):

```text
tryAt(candidate, orientations, slot, region, reserved):
  for R in authored orientation order:
    box = rotated occupied/conservative bounds
    t = targetMinimum(slot, alignment, support) - box.min
    if t and candidate minimum obey declared placement convention
       and translated box contained in region
       and separated from relevant reserved boxes:
       return placement(candidate,R,t,translated box)
  return no-fit
```
If placement increment applies to frame origin rather than footprint minimum in selected interface, snap frame first and verify resulting actual bounds; document which interface uses which convention. Initial placement operations use footprint minima relative to region lattice (the origin can be off lattice due to actual pivot); explicit anchor alignment uses exact target frame, reject if a separately required origin lattice cannot be satisfied. Do not silently round pivots.

- **Linear**: row axis U; start at inset aligned min; at each slot try candidates/orientations in stable order (selection as specified), perpendicular alignment min/center/max subject to exact lattice, support base W fixed. On accept reserve box, advance U to ceilLattice(box.maxU+gap). On rejection advance one U lattice step (optional proven equivalent safe skip only, never jump beyond a possible fit); stop when no positive slot or count reached. No early return at first exclusion. Center alignment rounds only placement slot within bounds, not physical geometry; prefer lower aligned coordinate on tie.
- **Grid**: row-major V then U, explicit pitch or derive each pitch from max footprint extent across eligible candidate orientations + gap; align pitch up to step. Use fixed grid slots; smaller items do not change subsequent pitch. Reject explicit pitch smaller than required extent+gap for selected candidate, or permit candidate only if actual reservation check still honors gap (recommended validate pitch against maximum to make slots predictable). Skip exclusions; do not shift next row or generate duplicate slot. Report count shortfall. No optimizing aisles.
- **Boundary**: explicit ordered edges; local along-edge U and inward V, chosen orientation relative to edge frame, inset from wall. Apply linear algorithm to each edge, using all prior accepted actual boxes as reservations in common region frame. Example room [0,100)×[0,100), items 20×20, gap 0, step 20: south edge minV=0 yields five at U=0,20,40,60,80. East edge minU=80, traverse V=0..80; first position [80,0] blocked by south corner, accept [80,20],[80,40],[80,60],[80,80]. Nine total, no corner duplicate, no lost other edge slots.
- **Supported population**: rows advance by max accepted depth in current row + gap. Start at minV, cursor U=minU, try eligible selection/orientations at cursor; on failure advance one lattice step U, not terminate row. On accept advance to maxU+gap aligned; record row maxV. End row when cursor beyond available width/count reached. Next V=ceilLattice(row maxV+gap) if placed any, otherwise advance one V step; restart U. All attempted candidate boxes checked against full W clearance, reservations including previous rows, support and extents. Group selection stays coherent per row; do not silently substitute within fixed group. If row empty, group may be advanced only when documented per group semantics; report unplaced group. Do not assume capacity for arbitrary variable shapes, algorithm is predictable heuristic not optimal packer.
- **Seeded distribution**: for each requested item, attempts=explicit positive integer (recommended default 32); choose candidate and permitted rotation per attempt via specified seed, compute min and max permissible lattice slots from actual extent; if no slot for that orientation count failed attempt. Draw U/V lattice indices uniformly using floor(unit*N) (W fixed to support or explicitly allowed if bounded volume placement without support). Accept only contained/separated full box, reserve immediately. When attempts exhausted, record item unplaced and continue next requested item, no infinite retries. Count all attempted draws in deterministic order. Empty or oversize candidate set yields useful refusal/shortfall, not silent shrink.

## 4. Surface effect seeds

All operations act on logical discrete cell coordinates, region-local, ordered. Parameter cm values convert explicitly to integer cell sizes or reject nonrepresentable sizes; no image files. Use base/current sRGB color, unchanged on inherit, opaque RGB result. Recommended stable hash for coordinate variation (integer operations, not order-dependent):
```ts
function cellHash(seed: number, x: number, y: number) {
  let h = (seed ^ Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca77)) >>> 0;
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x846ca68b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}
```
Feature cells use floor(u/featureWidth), floor(v/featureHeight), stable for negatives. Material variation: delta = round((2*hash/2^32-1)*amplitude) (integer RGB amplitude 0..255; clamp each channel); zero amplitude identity. Optional palette choice using hash. Weathering: explicit center and radius in physical cell units, distance to cell center; intensity in [0,1], p=intensity*max(0,1-distance/radius). If hash/2^32<p, apply authored replacement/variation; otherwise inherit. Clip domain; zero intensity identity, outside radius identity. Multiple centers apply in authored order or explicit max falloff, document chosen contract. Regular pattern: half-open rectangular fill; checkerboard parity with Euclidean floor; brick alternating offsets per row; periodic stripe width/period/phase; textual pattern row orientation top-to-bottom maps to V-up. All are the same effect contract, not separate shaders.

Branching crack: parameter start cell (or explicit seeded choice), initial cardinal direction, main length in steps (define length as number of unit moves; mark starting cell), width cells, turn probability/irregularity, branch probability, branch max length, total maximum branches, seed. Validate width>=1 and finite bounded step/branch count. Recommended prepare:
```text
mark start; visitedPath = [start]
for i in 1..mainSteps:
  draw turn decision; if turn, choose left/right with seeded draw
  try intended direction, then remaining nonreverse directions in stable order
  choose first in-domain unvisited cell; if none terminate this path
  move one cardinal cell and mark; append to visitedPath
  if branch budget >0 and seeded branch decision:
    record branch origin, heading perpendicular (seeded side), branch length
for each recorded branch in recorded order:
  mark origin; walk bounded branchSteps with same turn rule
  branch paths do not spawn further branches initially
  stop on boundary/dead end; no repeated random retry
widen marked centerline using square integer neighborhood:
  offsets per axis [-floor((width-1)/2), ceil((width-1)/2)]
  clip to domain; union marks
```
Allow a deterministic self-intersection strategy if documented; initial recommendation no revisiting along a path (branch origin belongs to main path, branch may stop on another path). Every branch starts at main path, no diagonal gaps; branch count/step limit bounds work. Report shortening if requested main length cannot be reached. Deterministic no-turn/no-branch interior path gives exact analytic cells. Same seed and input same prepared pattern regardless of render order; not every different seed must differ. Width is cosmetic, not voxel geometry.

Glyphs: reuse existing `src/preview/font.ts` 5×7 table (already includes A–Z, digits, space, punctuation), expose shared read-only glyph data or move pure table without changing existing contact-sheet output. Do not create another alphabet or font engine. Model text selects scale (positive integer cells), spacing (default 1 cell times scale), origin bottom-left in region U/V, rows top-down -> v=originV+(6-row)*scale plus subcell; unsupported character explicit diagnostic (existing preview's fallback '?' remains unchanged; modeler can choose '?' explicitly). For "A" use actual rows .###., #...#, #...#, #####, #...#, #...#, #...#; "A0" scale 1, spacing 1, width 11 height 7. Textual arbitrary patterns same marked-cell mechanism; support explicit color symbols, dot inherit, reject unequal row lengths; report clipping rather than silently pretending full fit. Preserve existing source text (no bitmap files). 
