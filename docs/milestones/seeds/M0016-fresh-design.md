# M0016 — FRESH physical and artistic design
Planning-only seed; source-reviewed against assigned revision, not executed. Dimensions in cm, intervals half-open. Adapt technical realization, preserve design intent. No other FRESH production inspected.

## Art direction
A refurbished small urban grocer: warm ivory stucco #E8DFC8, deep pine #23594B, dark graphite #303B3B, ochre accent #DDA34D, terracotta brick #A76A50, pale terrazzo #C9C4B4, honey oak #B98C52, galvanized steel #A6B1B0. Roof charcoal membrane #535A59, coping #828D8A. Fresh produce is the brightest accent, packaging restrained by family (tomato red, mustard, blue, cream). Avoid rainbow noise, uniform gray or uniformly saturated green. Strong horizontal storefront fascia, recessed dark glazing frames, asymmetrical entrance, striped canopy only over produce window, masonry plinth and corner pilasters. Architecture reads at 32 px/m; product geometry remains physically credible at inspection scale. Use opaque blue-gray reflective glazing with light/dark bands (no assumed transparency); actual entrance stays open.

## Site and plan
Coordinates X east/right, Z south/front, Y up. Building [0,1000] x [0,800]; floor top 0, slab y=-15..0, wall height 325, thickness 20. Roof slab y325..345, parapet y345..390, equipment <=490. Front pavement z800..1000, side service strip x1000..1150, rear apron z-130..0. No vehicles. Floor tile checker/rows subtle warm cream and gray, 40cm modules; service stockroom darker concrete. Pavement 50cm joints, curb with real raised edge outside walking route, selective wear not random confetti.
Front wall z780..800 openings: west display x65..365 y70..255; entrance x430..610 y0..235; east display x665..935 y70..255. Solid jambs, heads, plinth; glass behind frames with mullions at ~100cm intervals, sill protrudes 8cm. Door opening clear >=150cm (two sliding leaves represented parked alongside opening, not occupying threshold). Rear wall z0..20 delivery opening x740..900 y0..240; open service door parked clear. West wall x0..20: two narrow high windows z160..280 and 460..580 y180..260 optional; east wall x980..1000: service louvre z100..180 y200..260. Corner solids must meet without duplicate faces. Stockroom occupies x650..980,z20..250; partition x630..650 z20..250, front partition z250..265 x630..980, open passage x750..860 y0..220. Interior sales usable x20..980,z20..780 excluding stockroom. Clear routes: entrance x430..610 z660..780; main cross aisle z535..655 x140..880; east longitudinal x750..875 z265..535 to stock passage; stock path x750..860 z20..250. Check actual resolved solids, not just these allocations.
Fixture occupied allocations:
- Produce island x70..310 z600..735, height 100; shopper access east and front, avoid entrance. Two inclined fruit bins and one lower root bin, wood trim, black crates. Exterior matching produce stand x65..245 z850..910, clear approach x400..650; canopy above.
- Checkout x680..940 z625..745, height 95; customer front z745..780 is too shallow for queue, so orient checkout toward WEST: queue x610..680, extends into cross aisle if needed; keep main entrance x430..610 clear. Cashier stands x850..940 within fixture allocation; build L counter with west-facing customer edge, not a solid rectangle. Queue lane x610..680 is 70cm short local queue, extend west into open x610..750,z545..625; do not obstruct cross aisle. Use end-facing register and bagging extension.
- Gondola run A x190..280 z190..510; run B x460..550 z190..510. Each 3 bays (100cm wide along Z, with 10cm end trims); height 160. Double-sided access ±X. West aisle x80..190 >=110; middle x280..460 >=180; east x550..750 except stock partition x630..650 z<=250; accessible segment x550..630 is 80cm near rear end, keep z190..265 as short dead-end browsing not through-route. End access via z100..190 where unobstructed. Wall shelving x20..70 z200..520 faces +X (three bays). Back wall refrigeration x90..600 z20..90 facing +Z; clear approach z90..190. East wall chilled display x910..980 z300..520 faces -X; approach x780..910. Stock shelves x650..720 z40..210 face +X; pallets x885..965 z45..140, hand truck x890..950 z165..220; reserve passage x750..860. No products or props in circulation. Rear apron loading bollards outside x740..900 approach; exterior bench x700..850 z880..930, planter x900..960 z850..910, bin near side service area, small marked parking bay on right side if space allows without blocking delivery.
## Architecture details
Fascia x55..945 y265..320 z800..815 pine, cream sign centered over entrance: FRESH 5x7 glyphs, scale 6cm -> 174x42cm (5 letters *5 +4 spacing=29), origin x relative to sign around 350, y6; ochre leaf emblem to left (two stepped leaf shapes, stem). Smaller secondary sign 'MARKET' scale 2 on side or separate panel; no tiny illegible mandatory copy. Awning west x45..380 z800..875 y245..270, stepped slope from wall y275 to edge y245, 3 horizontal depth courses with alternating 35cm cream/green stripes (surface effects for color or actual fabric panels if silhouette meaningful), narrow scalloped valance and two brackets. No canopy through fascia text. Plinth y0..55 warm brick with 20x10cm mortar pattern; wall region variation amplitude 4–8, feature size 20–40cm, restrained. Downpipe at east-front corner 8cm square with collars, roof drain and shoe. Wall-mounted lamps over door/service door. Side louvre 8 slats with recess, not printed rectangle. Window frame use library model.window.frame width/height/depth/frame params; derive inner opening and mullions from configured size. Glass plane inside frame, not across entry. Layer ceiling fixtures with roof for interior visibility: 4 rectangular luminaire units 100x8x25 at y310, narrow housing and white diffuser. Roof: slab + 10cm coping, parapet 15cm thick, inset membrane seam pattern; skylight raised curb 120x180, stepped frame and opaque cool glazing; place with roof structure. Separate equipment: two HVAC units 120x85x75, raised feet, dark base, side grille bands, top fan opening stepped dark octagon with center hub and spokes; vent stack 35x35x65, cap wider by 10cm, flashing and conduit. Roof equipment separated from roof, no baked occlusion.

## Fixture cross-sections
All component local +Z front, +Y up, origin at lower back-left; dimensions actual solids, support origins derived from shelf top front-left. Use named orientation, compensate transformed occupied minima instead of assuming rotation around center.
Gondola bay width 100, depth 90, height 160. Central spine z42..48, charcoal kick/base y0..10 full width, two upright channels x0..4 and96..100 y10..160, top cap y155..160. Shelves extend each side: at y15,55,95,130 (top surfaces y18,58,98,133), depth 38 each side, front edge lip 3cm high ochre/cream label rail; upper shelf depth 32 optional. Back panel light warm gray, trim pine. Rear-facing side mirrored via explicit front -Z supports; support depth exclude lip/spine, height to next board minus clearance; top goods max 20cm to keep silhouette. Distinct end caps: slim green frame with inset cream price panel and two promotional cartons, not full aisle obstruction. Run bays align seamlessly, avoid duplicate intersecting side faces where possible. Wall bay 100x50x190, back y0..190 z0..4, base y0..10, boards y15,55,95,135,170, 3cm board, 3cm front rail; use standard shelving only if actual profile improved with local trim or an appropriate new reusable.
Refrigerated wall bay 120x70x205: back z0..10, base y0..22 with dark toe and grille, sides x0..5 and115..120, top hood y185..205 with green fascia, interior cool blue-white, shelf boards y45,85,125,165 depth 48, front z~60, dark edging. Open-front chilled merchandise (no opaque pane hiding it); cooler sides stepped at top, small control panel and grille. Group 4 bays along rear, 2 along east with adjusted widths to fit. Dairy cartons, bottles, trays; repeated family facings. Cooler end panels have meaningful seams.
Produce island 240x125x100: legs 8x8, bottom stretcher, lower deck y15, upper deck y65; three 75cm bays separated by 5cm rails, bins angled visually via stepped bed (rear height 90, front 72) with flat terraces for supported stock. Open crate: 60x40x18, slat base 2cm, corner posts 4x4, side slats y3..8 and 11..16, gaps real, dark interior; fill fruit clusters supported by bottom, no sealed colored cube. Produce stand 180x60x95 uses same crate family, weather-resistant timber/metal stand, small price sign.
Checkout local counter width 120 depth 65 height 95: plinth y0..10 inset 5, pine cabinet, dark belt inset into oak worktop y90..95, belt 65x42, silver edge strips; bagging extension 45x55, side drawer seams (effects), POS stand 10x10x18, screen 30x20x5 at y115 dark face with small blue display, scanner 20x12, card reader, cash drawer and basket stack. For L composition orient customer edge west, open cashier standing pocket at least 60x70; do not fill allocated envelope. Floor lane remains navigable.
Stock shelf metal 120x60x190 with four shelves, brown cases and crates, pallet 100x80x14 (three runners, top slats, visible fork voids). Hand truck 45x45x115: two wheels 18cm stepped discs, axle, tubular uprights, toe plate, handle crossbar. Bench with 3 timber slats, metal feet and backrest; waste bin 45x45x80 with lid lip and recessed opening; planter 55x55x50 with inset soil and staggered foliage clusters.

## Merchandise design (intrinsic dimensions, not current pixel scale)
Use existing drink_can (9x12x9) with coordinated body/label/metal/mark variants; don't fake can by rectangular block. New reusable families each local source/schema/manifest, only share true common helpers; local FRESH assortment chooses palettes and quantities.
- Carton 8x22x8: body 8x17x8, gable y17..21 stepped symmetric roof along X, 2cm ridge and cap/seam. Front cream panel with blue or green band and small glyph/logo; side nutrition stripe, use surface effects, no extruded labels. Milk/juice palette variations.
- Bottle 8x26x8: stepped octagonal body y0..16, shoulder narrows y16..20, neck 4x4 y20..24, cap 5x5 y24..26. Dark green or amber, cap off-white, front label cream with colored stripe. Detergent bottle 12x25x8 optional, handle opening real if used.
- Cereal/pasta box 16x28x7, rigid rectangle with slight top flap seam via effects; main warm paper, large contrasting lower panel and motif, front upright lettering. Short canned-food cases 12x16x9 alternative, not all stock identical boxes.
- Apple 8x8x8 stepped rounded body: y0 and7 central 4x4; y1 and6 octagon 6x6; y2..5 octagon 8x8, stem 1x2x1 atop and leaf 3x1x2. Orange 8cm similar without stem, carrot elongated tapered 4x4x18 with 3 green stalks, potato 8x6x10 irregular stepped outline, lettuce 14x12x14 layered green lobes (three colors, no solid cube). Use physically separate pieces or slices. Cluster by type and controlled color variation; front rows of fruit visibly round, not monolithic piles.
- Bread loaf 22x12x10 with rounded stepped crown, warm crust and pale cut face, scoring as surface motif; chilled tray 18x5x12 with dark base lip and pale/pink contents. Stock box 40x30x30 cardboard with flap seams and shipping label, crate empty vs stocked separately.
- Shopping basket 42x26x30 open rim, slatted sides/holes and handle folded or upright; stack near entrance x370..420,z700..750 leaving entrance clear. Price cards on fixture rails use coherent cream/ochre strips with dark digits only when readable. Group shelf facings: A west preserves/condiments (cans, bottles), A east cereals/pasta; B west snacks/bread, B east household drinks/cartons. Lower tiers taller cases, upper lighter small items; consistent rows facing shopper, vary gaps intentionally, no uniform random rainbow. Preserve visibly stocked shelves and reserves without demanding an item count. Isolated merchandise must still look manufactured rather than plain cubes.

## Source-reviewed adaptable TypeScript seed
Use API.md and actual library examples; below uses documented model, defineModel, integer, string, geometry, slices and supported_population shapes. Not compiled. For gondola front support, U=+X,V=-Z,W=+Y; origin at front edge of usable board, rear support rotated with U=-X,V=+Z,W=+Y. Example front board occupies x4..96,z48..86,y55..58; support x4..96,z50..83, y58..95, use origin [4,58,83], size [92,33,37]. Rear board z4..42; region origin [96,58,7], size [92,33,37], frame front -z. Use actual lip clearance and configured height. 
```ts
import { defineModel, integer, string, model, geometry, slices } from "ai-sprite-asset-bench/author";
export const gondola = defineModel({
 width_cm: integer({default:100,min:80,max:140}),
 frame_color: string({default:"#303B3B"}),
 board_color: string({default:"#C8C7B9"}),
}, p => {
 const w=p.width_cm;
 const pieces = [
 {key:"base",sizeCm:[w,10,90] as [number,number,number],material:p.frame_color},
 {key:"spine",minCm:[0,10,42] as [number,number,number],sizeCm:[w,145,6] as [number,number,number],material:p.board_color},
 {key:"top",minCm:[0,155,42] as [number,number,number],sizeCm:[w,5,6] as [number,number,number],material:p.frame_color},
 ];
 const regions=[];
 for(const [i,y] of [15,55,95,130].entries()){
   for(const front of [true,false]){
     const k=(front?"front":"back")+i;
     pieces.push({key:k+"_board",minCm:[4,y,front?48:4],sizeCm:[w-8,3,38],material:p.board_color});
     pieces.push({key:k+"_rail",minCm:[4,y+3,front?84:4],sizeCm:[w-8,3,2],material:"#DDA34D"});
     regions.push({id:k,kind:"box" as const,role:"storage_volume",positionCm:front?[4,y+3,83]:[w-4,y+3,7],sizeCm:[w-8,33,[37,37,32,20][i]],frame:{up:"+y" as const,front:front?"+z" as const:"-z" as const},support:true});
   }
 }
 // Add upright channels, plinth detail and end trim as section describes.
 // Contextually type tuples/regions using actual exported types or inline model spec.
 return {pieces,regions};
});
```
For stock on a composed shelf: child {key:"bay",use:gondola,...}; another child {key:"front_stock",place:{use:"placement.supported_population",region:"bay:front1",candidates:[{use:"model.container.drink_can",parameters:{body_color:"#B64938",label_color:"#E8DFC8",mark:"F"}}],count:8,options:{gap_cm:1},select:{use:"selection.uniform",options:{seed:32}}},partition:"stock"}. Repeat by tier and family, derive count from fit; explicit row placement is appropriate if operation produces irregular facings. Never shrink general asset to fit. Use semantic frame with +Y up and explicit front direction for each fixture; resolve actual bounds.
Concrete bottle geometry cross-section seed:
```ts
const BODY = `
..BBBB..
.BBBBBB.
BBBBBBBB
BBBBBBBB
BBBBBBBB
BBBBBBBB
.BBBBBB.
..BBBB..
`;
const SHOULDER = `
........
..BBBB..
.BBBBBB.
.BBBBBB.
.BBBBBB.
.BBBBBB.
..BBBB..
........
`;
const NECK = `
........
........
..BBBB..
..BBBB..
..BBBB..
..BBBB..
........
........
`;
const CAP = `
........
.CCCCC..
.CCCCC..
.CCCCC..
.CCCCC..
.CCCCC..
........
........
`;
export const bottleShape=geometry({key:"bottle_shape",size:[8,26,8],cellCm:1,palette:{B:"#526846",C:"#D9D4C1"},operations:[slices("y",[0,16],BODY),slices("y",[17,19],SHOULDER),slices("y",[20,23],NECK),slices("y",[24,25],CAP)]});
```
Use slot materials instead of literals for meaningful variants. Front plane z=8, x2..6 y4..15; attach a label effect like drink_can model: planar_region step1 with pattern fill rect and small mark if it fits. On larger cartons use 5x7 text inside exact plane; no geometry for printing. Floor and fascia effects follow shop_miniature target/region pattern; inspect operation schemas for checker and stripes. For roof top use orientation so planar normal +Y; derive coordinates from actual face. Seed is source-reviewed at API level, not compiled; tuple typing and any operation-specific details must be checked locally.
## Composition
Root model key fresh, explicit partitions ground, shell, fixtures, stock, exterior, roof, rooftop_equipment with meaningful stable priorities, e.g. 0..6. Collapse child groups deliberately or map fixture structure/contents; roof lights map to roof. Ground/pavement stays when roof omitted. Use same origin/profile in full and roof-off exports, preferably derive both from same component list filtered by partition, not duplicate geometry or shift coordinates. Actual package target fresh; optional roof-off preview via native supported variant or combined registered partition images using existing preview/composition tools, not alternative renderer. No generic runtime compositor required. Store production files under assigned folder, common profile outside it. Use small model-local helpers, explicit material roles, no whole-store mega-generator. General reusable assets in library only when portable; FRESH signage, layout, assortment, palette local. Catalog generated from metadata.
## Review discriminators
Full-store front oblique inspection (azimuth 35–45, elevation 30–40, ~64 px/m) shows sign, canopy, window frames, door recess, roof equipment and site. Roof-off top/oblique (elevation 65–90) shows main aisle continuity, separate stockroom and display density. Canonical full and roof-off at common 45/32 for registration. Isolated stocked gondola at ~128 px/m (front and opposite), produce/checkout at ~128, representative bottle/carton/can at 256–512 px/m: readable shape/labels/trim and actual supports. Reuse representative images rather than per-item matrix. Reject solid produce blocks, generic facings, hidden labels, sparse fixtures, opaque door blockers, roof-on-only evidence, and merely valid blockout. Technical verification details in milestone.
