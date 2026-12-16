// PLANNING SEED ONLY. This is the intended populated scene, not an active production source.
// Move each reusable to its own model folder as appropriate; update imports and manifest source ids.
// This composition owns FRESH's placement and assortment decisions, not general model geometry.
import { model, configure, type ChildInput, type ModelRef, type CandidateInput, type Vec3, type Facing } from "ai-sprite-asset-bench/author";
import { ground, shellChildren, roof } from "./architecture";
import { gondola, gondolaEnd, wallBay, cooler, checkout, bagging, produceTable, outdoorStand, produceCrate, stockRack } from "./fixtures";
import { carton, bottle, cerealBox, apple, orange, carrot, potato, lettuce, loaf, chilledTray, stockBox } from "./merchandise";
import { roofEquipment, pallet, handTruck, bench, bin, planter, bollard, shoppingBasket } from "./equipment";
const pine="#23594B", cream="#E8DFC8", ochre="#DDA34D";
type Tier={candidates:readonly CandidateInput[];count:number;seed:number;gap?:number};
const c=(use:ModelRef,parameters?:Record<string,unknown>):CandidateInput=>({use,parameters});
const tier=(count:number,seed:number,...candidates:CandidateInput[]):Tier=>({count,seed,candidates});
// Use this local helper only for shop assortment. It expresses native supported population,
// not a new placement algorithm. count is a reviewed intended visible density, not a quota.
const populate=(key:string,region:string,t:Tier):ChildInput=>({key,partition:"stock",place:{
 use:"placement.supported_population",region,candidates:t.candidates,count:t.count,
 stepCm:1,options:{gap_cm:t.gap??1,inset_u_cm:1,inset_v_cm:1,group:"row"},
 select:{use:"selection.uniform",options:{seed:t.seed}},requireAll:true,
}});
const subparts=[{name:"fixtures",priority:0},{name:"stock",priority:1}];
const cans=[
 c("model.container.drink_can",{body_color:"#B64938",label_color:"#F2D8A5",mark:"T"}),
 c("model.container.drink_can",{body_color:"#A0A75A",label_color:"#F4E6C6",mark:"P"}),
 c("model.container.drink_can",{body_color:"#E1BD6A",label_color:"#B64938",mark:"B"}),
];
const bottles=[c(bottle,{body:"#526846",accent:"#A84633"}),c(bottle,{body:"#936747",accent:"#587B68"})];
const boxes=[c(cerealBox,{paper:"#E9C07C",accent:"#A84B32",mark:"O"}),c(cerealBox,{paper:"#DDDBBD",accent:"#5C8871",mark:"W"})];
const milk=[c(carton,{paper:"#F1E9CD",accent:"#638DAD",mark:"M"}),c(carton,{paper:"#F1E9CD",accent:"#71956B",mark:"M"})];
const juice=[c(carton,{paper:"#F1E9CD",accent:"#D18D40",mark:"J"}),c(carton,{paper:"#F1E9CD",accent:"#A84B32",mark:"J"})];
const trays=[c(chilledTray,{contents:"#C88176"}),c(chilledTray,{contents:"#D8C6A0"})];
const shipping=[c(stockBox,{paper:"#AC8B61",mark:"F"}),c(stockBox,{paper:"#C5AB82",mark:"S"})];
// Each of the two faces is four distinct tiers; top clear height 20cm, so no tall cartons or bottles.
// Rows start at the outward support edge. Vary product families across bays, not random across scene.
const preserve=(s:number):Tier[]=>[tier(2,s,...shipping),tier(15,s+1,...cans),tier(15,s+2,...bottles),tier(13,s+3,...cans)];
const cereal=(s:number):Tier[]=>[tier(8,s,...boxes),tier(10,s+1,...boxes),tier(9,s+2,...boxes),tier(12,s+3,...cans)];
const bakery=(s:number):Tier[]=>[tier(6,s,c(loaf)),tier(7,s+1,c(loaf)),tier(9,s+2,...boxes),tier(6,s+3,c(loaf))];
const beverage=(s:number):Tier[]=>[tier(15,s,...juice),tier(16,s+1,...bottles),tier(15,s+2,...juice),tier(14,s+3,...cans)];
const gondolaStocked=(id:string,west:Tier[],east:Tier[])=>model({key:id,partitions:subparts,partition:"fixtures",children:[
 {key:"bay",use:gondola,partition:"fixtures"},
 ...west.map((t,i)=>populate("west_"+i,"bay:front"+i,t)),
 ...east.map((t,i)=>populate("east_"+i,"bay:back"+i,t)),
]});
const singleStocked=(id:string,use:ModelRef,tiers:Tier[])=>model({key:id,partitions:subparts,partition:"fixtures",children:[
 {key:"bay",use,partition:"fixtures"},...tiers.map((t,i)=>populate("goods_"+i,"bay:tier_"+i,t))
]});
const stocked=(key:string,use:ModelRef,positionCm:Vec3,orientation?:Facing):ChildInput=>({key,use,positionCm,orientation,partitionMap:{fixtures:"fixtures",stock:"stock"}});
const place=(key:string,use:ModelRef,positionCm:Vec3,partition:string,orientation?:Facing):ChildInput=>({key,use,positionCm,partition,orientation});

// Floor revision A1: A x190..280, B x430..520. This gives 110cm rear browsing aisle between
// B and stockroom west partition and 150cm central aisle. Checkout west-facing x800..865,
// customer queue x660..800. Standing pocket east of counter x865..935,z625..690.
const rows:ChildInput[]=[];
for(const [row,x,western,eastern] of [["a",190,preserve,cereal],["b",430,bakery,beverage]] as const){
 for(let i=0;i<3;i++){
  const id="gondola_"+row+"_"+i;
  rows.push(stocked(id,gondolaStocked(id,western(100+i*19),eastern(200+i*19)),[x+90,0,200+100*i],{up:"+y",front:"-x"}));
 }
 rows.push(place(row+"_rear_end",gondolaEnd,[x+90,0,200],"fixtures",{up:"+y",front:"-z"}));
 rows.push(place(row+"_front_end",gondolaEnd,[x,0,500],"fixtures"));
}
const wallStock=(s:number):Tier[]=>[tier(2,s,...shipping),tier(12,s+1,...cans),tier(10,s+2,...boxes),tier(10,s+3,...boxes),tier(8,s+4,...cans)];
const wallRows=Array.from({length:3},(_,i)=>stocked("wall_"+i,singleStocked("stocked_wall_"+i,wallBay,wallStock(300+i*11)),[20,0,310+100*i],{up:"+y",front:"+x"}));
const chilled=(s:number,variant:number):Tier[]=>[
 tier(8,s,...trays),tier(16,s+1,...(variant===0?milk:juice)),tier(15,s+2,...(variant===0?milk:bottles)),
 // clear height 24cm on tier 3; cartons fit, tall bottles do not.
 tier(12,s+3,...(variant===0?milk:juice)),tier(8,s+4,...trays)
];
const coolerRows:ChildInput[]=[
 ...Array.from({length:4},(_,i)=>stocked("rear_cooler_"+i,singleStocked("stocked_rear_cooler_"+i,cooler,chilled(400+i*13,i%2)),[90+120*i,0,20])),
 ...Array.from({length:2},(_,i)=>stocked("east_cooler_"+i,singleStocked("stocked_east_cooler_"+i,configure(cooler,{width_cm:110}),chilled(500+i*13,i%2)),[980,0,300+110*i],{up:"+y",front:"-x"})),
];
// Place crates with actual supported fruit. Display insert is a physical raised floor inside crate;
// it raises fruit above the slatted rim, not a collision or floating-offset trick.
const loadedCrate=(id:string,t:Tier)=>model({key:id,partitions:subparts,partition:"fixtures",children:[
 {key:"crate",use:produceCrate,parameters:{display_insert:true},partition:"fixtures"},
 populate("fruit","crate:contents",t)
]});
const fruits:Tier[]=[
 tier(14,601,c(apple,{skin:"#B84937"}),c(apple,{skin:"#CF6845"}),c(apple,{skin:"#8CA755"})),
 tier(14,602,c(orange,{skin:"#E6A047"}),c(orange,{skin:"#E2B55D"})),
 tier(10,603,c(potato)),tier(6,604,c(lettuce)),
 tier(6,605,c(carrot)),tier(12,606,c(apple,{skin:"#A8AC57"}),c(apple,{skin:"#D2BA68"})),
];
const crateOn=(key:string,region:string,t:Tier,seed:number):ChildInput=>({key,partition:"stock",place:{
 use:"placement.supported_population",region,candidates:[c(loadedCrate("loaded_"+key,t))],count:1,stepCm:1,
 options:{gap_cm:0,inset_u_cm:2,inset_v_cm:1},
 select:{use:"selection.uniform",options:{seed}},requireAll:true
}});
// Root stock group intentionally includes these loaded crates as indivisible stocked display units.
// This is a production-local composition choice, not a constraint on general empty crate assets.
const produce= model({key:"stocked_produce",partitions:subparts,partition:"fixtures",children:[
 {key:"table",use:produceTable,partition:"fixtures"},
 ...fruits.map((t,i)=>crateOn("display_"+i,"table:"+(i<3?"front_bin_"+i:"back_bin_"+(i-3)),t,620+i))
]});
const exteriorProduce=model({key:"exterior_produce",children:[
 {key:"stand",use:outdoorStand},
 crateOn("out_left","stand:left",fruits[0]!,630),
 crateOn("out_right","stand:right",fruits[1]!,631)
 ],partitions:subparts,partition:"fixtures"});
const reserveRack=singleStocked("stocked_reserve",stockRack,[tier(3,701,...shipping),tier(3,702,...shipping),tier(3,703,...shipping),tier(2,704,...shipping)]);
const loadedPallet=model({key:"loaded_pallet",partitions:subparts,partition:"fixtures",children:[
 {key:"pallet",use:pallet,partition:"fixtures"},
 // Deliberate 2x2 cases on deck, second tier on actual cases. Do not populate both the full
 // support and explicit cases or they would collide. Case dimensions 40x30x30.
 ...[[5,14,5],[50,14,5],[5,14,40],[50,14,40],[5,44,5],[50,44,5]].map((p,i)=>({key:"case_"+i,use:stockBox,parameters:{mark:i%2?"S":"F"},positionCm:p as unknown as Vec3,partition:"stock"}))
]});
const basketStack=model({key:"basket_stack",children:[
 {key:"basket_low",use:shoppingBasket},
 {key:"basket_high",use:shoppingBasket,positionCm:[0,31,0]}
 ]});
// A simple nested basket stack should actually have interleaved nested tapered walls or separated
// physical support, not hover. For this seed use a small stand with two side-by-side baskets instead.
const basketStation=model({key:"basket_station",pieces:[
 {key:"plinth",minCm:[0,0,0],sizeCm:[48,10,60],material:"#303B3B"},
 {key:"back",minCm:[0,10,0],sizeCm:[48,65,4],material:pine},
 {key:"upper",minCm:[0,43,4],sizeCm:[48,3,56],material:"#B98C52"},
 ],children:[
 {key:"low_basket",use:shoppingBasket,positionCm:[3,10,7]},
 {key:"upper_basket",use:shoppingBasket,positionCm:[3,46,7]}
 ]});
const exterior:ChildInput[]=[
 place("outside_produce",exteriorProduce,[65,0,850],"exterior"),
 place("bench",bench,[700,0,880],"exterior"),
 place("planter",planter,[900,0,850],"exterior"),
 place("bin",bin,[1035,0,700],"exterior",{up:"+y",front:"+z"}),
 place("bollard_w",bollard,[705,0,-40],"exterior"),place("bollard_e",bollard,[915,0,-40],"exterior")
];
const all:ChildInput[]=[
 place("ground",ground,[0,0,0],"ground"),
 ...shellChildren.map(ch=>({...ch,partition:"shell"})),
 ...rows,...wallRows,...coolerRows,
 stocked("produce",produce,[70,0,600]),
 place("checkout",checkout,[865,0,625],"fixtures",{up:"+y",front:"-x"}),
 place("bagging",bagging,[865,0,690],"fixtures"),
 place("basket_station",basketStation,[370,0,700],"fixtures"),
 stocked("reserve_rack",reserveRack,[650,0,205],{up:"+y",front:"+x"}),
 // Pallet rotated +Z unchanged; 100 width => use x865..965; keep x750..860 clear.
 stocked("pallet",loadedPallet,[865,0,45]),
 place("hand_truck",handTruck,[897,0,170],"fixtures"),
 ...exterior,
 place("roof",roof,[0,0,0],"roof"),
 place("roof_equipment",roofEquipment,[0,0,0],"rooftop_equipment"),
];
const partitions=["ground","shell","fixtures","stock","exterior","roof","rooftop_equipment"].map((name,priority)=>({name,priority}));
export const fresh=model({key:"fresh",partition:"ground",partitions,children:all});
export const freshRoofOff=model({key:"fresh_roof_off",partition:"ground",partitions,children:all.filter(ch=>ch.partition!=="roof"&&ch.partition!=="rooftop_equipment")});
export const freshRoofOnly=model({key:"fresh_roof_without_equipment",partition:"ground",partitions,children:all.filter(ch=>ch.partition!=="rooftop_equipment")});
// Use shared common profile for registered native previews and production; only fresh is required package target.
// Native preview variants may crop differently; use common origin/offsets when comparing. No secondary renderer.
// Remove unused explanatory basketStack seed when adopting. No requirement to preserve these exact helpers.
