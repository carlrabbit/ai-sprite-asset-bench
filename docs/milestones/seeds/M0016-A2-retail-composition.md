# M0016 A2 — Finished retail composition (2026-12-16)

State: ready. Planner review of A1 native exterior, overhead, oblique, gondola, produce and package images found a credible foundation but an excessively empty eastern sales floor, repetitive merchandise, dominant floor checker and underdeveloped elevations. These are primarily planning defects, not a failure to implement A1. Retain the delivered models and technical pipeline. No framework change, other production inspection or merge.

## 1. Revised physical composition

All coordinates in cm, world X/Y/Z, Y=0 floor. Preserve A1 routes and actual clearances except where explicitly revised below. Add a low promotional island X=640..720, Z=300..490, height 110 maximum; this leaves 120 cm between gondola B (ends X=520) and island, 33 cm buffer before the protected east lane starts at X=753, and 190 cm to east cooler face X=910. Cross aisle Z=525..625 remains unchanged. Island is double-sided, facing ±X. Use two 90cm-wide bays along Z with 10cm separation or one continuous fixture. The following concrete local seed uses world-aligned geometry (local X=0..80, Z=0..190), translated [640,0,300]. Keep fixture and stock partitions separate. No new generic factory.

```ts
import { model, type PieceInput, type RegionInput, type Vec3 } from "ai-sprite-asset-bench/author";
const b = (key:string,minCm:Vec3,sizeCm:Vec3,material:string):PieceInput => ({key,minCm,sizeCm,material});
const pine="#23594B", oak="#B98C52", dark="#303B3B", gold="#DDA34D";
const pieces:PieceInput[] = [
 b("plinth",[4,0,4],[72,10,182],dark),
 b("base",[0,10,0],[80,5,190],oak),
 b("spine",[38,15,0],[4,85,190],pine),
 b("cap",[35,100,0],[10,5,190],oak),
 ...[0,186].map((z,i)=>b("end_"+i,[0,15,z],[80,75,4],pine)),
];
const regions:RegionInput[]=[];
for(const [i,y] of [15,53].entries()){
 for(const west of [true,false]){
  const k=(west?"west":"east")+i;
  const x=west?0:42;
  pieces.push(b(k+"_board",[x,y,4],[38,3,182],oak),
    b(k+"_rail",[west?0:78,y+3,4],[2,3,182],gold));
  regions.push({id:k,kind:"box",role:"storage_volume",support:true,
    positionCm:west?[3,y+3,4]:[77,y+3,186],
    sizeCm:[182,34,32],frame:{up:"+y",front:west?"-x":"+x"}});
 }
}
export const promotionIsland=model({key:"promotion_island",pieces,regions});
```

Support anchors use U along Z for -X and -Z for +X, V inward; verify actual resolved support contact and orientation. Stock west lower 8 cereal boxes, west upper 12 cans; east lower 12 bottles, east upper 8 loaves (22×10 footprint, 32cm height clearance). Use existing supported_population with same deterministic 1cm gap/insets. No product shrink. End panels add cream text DEALS and a gold price stripe via planar effects on ±Z; no floating signage. Add a small upright checkout impulse display on existing counter local X=0..7, Z=18..60 only if it does not intersect belt or rails; alternatively use the free worktop X=0..75,Z=0..14 with a 60×12×15cm shallow tray at Y=92, 6 cans in one row on its actual support. Do not obstruct scanner, reader, register or cashier pocket. Add a small receipt roll beside register only where actual clearance exists. Keep queue open; floor markings rather than barriers.

## 2. Assortment design

Current three adjacent bays repeat identical tier functions. Replace with explicit per-bay tier schedules, using existing candidate variants and deterministic row grouping. Tier order bottom to top; counts below are design targets, adapt only for actual fit. C=can, B=bottle, X=cereal box, L=loaf, S=shipping case, J=juice carton, M=milk carton, T=chilled tray.
| Bay | West | East |
|---|---|---|
| A0 | S2 C15 C12 C13 | X8 X10 X9 C12 |
| A1 | C15 C12 B15 C10 | X10 C12 X8 L6 |
| A2 | S2 B15 C15 C13 | X8 X9 C12 C10 |
| B0 | L6 L6 X9 L6 | J15 B16 J15 C14 |
| B1 | X8 L6 L6 C12 | B15 J15 B12 C12 |
| B2 | L6 X9 L6 L6 | J12 M15 B15 C10 |

Use distinct existing label palettes by bay (red/cream, olive/cream, ochre/red; carton blue/green/orange), not random per item. Preserve actual product dimensions and supported rows. For wall bays differentiate dry pantry, breakfast and bulk reserve; use existing tier schedules with compatible family substitutions. Rear coolers alternate dairy, juice, chilled trays by bay rather than identical shelf patterns; top tier trays only. Preserve produce table and visible fruit.

## 3. Material zoning and interior architecture

Ground: change sales checker colors to #D6CDB8 and #CDC5B3, 40cm tile unchanged; add subtle 1cm grout lines only if readable without overpowering stock. Entry mat X=445..595 Z=735..775 as flat surface effect, charcoal #65736C, border #46554D. Queue markings X=670..790 Z=650..730 as two short ochre lines, not obstacles. Stockroom remains gray. Use actual planar local U/V mapping (sales floor origin [20,0,780], V toward -Z); no geometry above floor for markings.

Add wall-mounted department panels above existing fixtures: rear interior X=110..550,Y=235..270,Z=20..23, facing +Z, split DAIRY / CHILLED; west interior X=20..23,Y=235..270,Z=230..490, facing +X, PANTRY; east interior X=977..980,Y=235..270,Z=310..510, facing -X, COLD DRINKS. Pine panels with cream glyphs and ochre bottom line. Stockroom front wall left segment X=655..745,Y=230..260,Z=265..268, STAFF ONLY or STOCK in compact lettering. All above person-height route checks, supported by wall; no window coverage. Use existing detailing.text and pattern; check actual glyph fit and face orientation. Add low-contrast interior wall base trim using surface effects rather than protruding into protected aisles. No arbitrary clutter.

## 4. Exterior and reserve

East exterior blank wall: add a horizontal pine belt at Y=275..290, Z=210..720 on actual wall face X=1000, interrupted at corners; a cream-framed FRESH MARKET poster panel X=1000..1004,Y=125..205,Z=565..695, facing +X; a second small service notice near louvre at Z=200..245,Y=145..180. Add two restrained wall-mounted lamps at Z=300 and 680,Y=235..255, projection <=12cm. West exterior gets matching belt and one framed poster, no invented openings. Use actual wall surface effects for belts, avoid louvre. Rear apron: paint two loading bay boundary lines outside X=745..895 service route, add small DELIVERY sign above aperture, retain bollards and door track. East walk: add 50cm paving grid in muted #96998F, preserve continuous walk; rear apron subtle variation amplitude 4. Do not extend footprint or add parking/vehicles.

Stockroom: add a narrow rear-facing reserve shelf against rear wall X=650..735,Z=20..60, height 150, facing +Z; use a local compact rack 85×40 with four posts, three 4cm boards at Y=10,58,106, actual support 77×32, 1 case per tier. **Conflict check:** existing west rack occupies X=650..710,Z=45..205, so restrict new rack depth to 25cm (Z=20..45) and use smaller cereal boxes/cartons instead of 30cm-deep cases; alternatively omit rack and add two cases to existing pallet stack at Y=74, on rear cases, maintaining stability. Preferred solution is the latter, plus a small wall-mounted inventory clipboard on stockroom wall above rack. No encroachment on stock passage X=753..857 or delivery lane. Do not stack above safe support or interfere with hand truck.

## 5. Reopened acceptance and verification

Reopen AC-01,02,04,06 for the above visual/physical corrections; AC-07,08,09,10 require refreshed evidence for changed final source/publication. AC-03 and AC-05 accepted for A1 existing fixtures/roof; new island and checkout additions checked under AC-02/04. Preserve all original requirements. No new AC or broad testing infrastructure.

Resolve final source, verify actual occupied route rectangles (A1 plus island bypass X=520..640,Z=300..490), support contacts, stock intersections and deterministic population; verify panel/marking effect binding and actual face orientation. Check catalog only if library changed, typecheck, focused lint, build only if necessary for native route. Existing unrelated lint defect remains reported, do not fix. Use same exact common profile and owned native lifecycle, regenerate final package and representative evidence, retain original A1 images in Git history. Refresh registered full/roof-off/roof-without-equipment, overhead, oblique (include east side), exterior, isolated promotion and checkout, representative varied gondola evidence. Verify final manifest/registration/depth/cleanup per original milestone. Do not rerun unrelated suites. Update ledger with actual facts and report deviations. Planner reviews visual result before acceptance.

Planner limitations: A2 coordinates and seed are source-informed design recommendations, not compiled or rendered. Island nominal packing and clearance are analytical; actual transforms, support, effect binding and artistic result remain to be verified. No changes to product code by planner.
