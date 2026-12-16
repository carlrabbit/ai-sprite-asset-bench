// PLANNING SEED ONLY; equipment and external furniture are independent physical assets.
import { model, defineModel, string, geometry, slices, type PieceInput, type RegionInput, type Vec3 } from "ai-sprite-asset-bench/author";
const pine="#23594B", graphite="#303B3B", oak="#B98C52", cream="#E8DFC8", metal="#A6B1B0";
const b=(key:string,minCm:Vec3,sizeCm:Vec3,material:string):PieceInput=>({key,minCm,sizeCm,material});
const face=(id:string,p:Vec3,s:readonly[number,number]):RegionInput=>({id,kind:"planar_region",role:"exterior_surface",positionCm:p,sizeCm:s,stepCm:1});
const support=(id:string,p:Vec3,s:Vec3):RegionInput=>({id,kind:"box",role:"storage_volume",positionCm:p,sizeCm:s,frame:{up:"+y",front:"+z"},support:true});

// Condenser 120x85x75 cm excluding optional short service piping; fan represented by real raised hub
// and stepped octagonal grille. Body has removable panel seams and actual casing trim.
const fanGrille=geometry({key:"fan_grille",size:[7,1,7],cellCm:10,originCm:[-20,-60,-10],palette:{D:"#303B3B",M:"#7B8884"},operations:[
 slices("y",0,[
 "..DDD..",
 ".DMDMD.",
 "DMDMDMD",
 "DMMMMMD",
 "DMDMDMD",
 ".DMDMD.",
 "..DDD..",
 ])
]});
export const condenser=model({key:"condenser",pieces:[
 ...[[5,5],[100,5],[5,65],[100,65]].map(([x,z],i)=>b("foot_"+i,[x!,0,z!],[15,8,15],graphite)),
 b("base",[0,8,0],[120,8,85],"#76817E"),b("case",[4,16,4],[112,44,77],"#B1BAB4"),
 b("top_edge",[0,60,0],[120,4,85],"#C4CBC0"),
 b("fan_hub",[50,70,40],[10,5,10],metal),
 b("service_panel",[94,18,81],[20,35,3],"#8B9690"),
 b("service_handle",[100,31,84],[8,3,2],graphite),
 b("pipe_low",[116,18,15],[10,5,5],"#7A9290"),b("pipe_high",[116,34,15],[10,5,5],"#7A9290"),
 ],geometry:[fanGrille],regions:[
 face("front_grille",[8,20,81],[82,32]),{...face("left_grille",[4,20,4],[77,32]),quarterTurns:[0,3,0]},
 face("service_print",[94,18,84],[20,35]),
 ],effects:[
 {region:"front_grille",use:"detailing.pattern",parameters:{kind:"stripes",axis:"v",width_cm:2,period_cm:4,color:graphite}},
 {region:"left_grille",use:"detailing.pattern",parameters:{kind:"stripes",axis:"v",width_cm:2,period_cm:4,color:graphite}},
 {region:"service_print",use:"detailing.text",parameters:{text:"AC",color:graphite,origin_cm:[4,23],scale:1}}
 ]});
// Fan grille occupies y60..70; top_edge originally y60..64 would overlap.
// Adopt top_edge as a thin cap ending at y60, or recess grille into actual opening; retain
// octagonal silhouette/contrast and hub without coincident geometry. Use model-local geometry origin.
export const vent=model({key:"vent",pieces:[
 b("flashing",[0,0,0],[45,3,45],metal),
 b("stack",[8,3,8],[29,46,29],"#778580"),
 b("flange",[5,49,5],[35,4,35],graphite),
 ...[[7,7],[34,7],[7,34],[34,34]].map(([x,z],i)=>b("spacer_"+i,[x!,53,z!],[4,9,4],metal)),
 b("hood",[2,62,2],[41,4,41],"#A5ADAA"),b("hood_top",[7,66,7],[31,4,31],"#C1C7BE")
 ]});
export const roofEquipment=model({key:"roof_equipment",children:[
 {key:"ac_a",use:condenser,positionCm:[665,345,115]},
 {key:"ac_b",use:condenser,positionCm:[665,345,245]},
 {key:"vent",use:vent,positionCm:[120,345,610]},
 ],pieces:[
 b("pipe_run_a",[790,363,130],[15,5,5],"#7A9290"),b("pipe_run_b",[790,379,130],[15,5,5],"#7A9290"),
 b("conduit_a",[800,345,130],[5,18,5],"#7A9290"),b("conduit_b",[800,345,130],[5,5,150],"#7A9290"),
 b("pipe_saddle_a",[793,345,180],[19,4,10],graphite),b("pipe_saddle_b",[793,345,245],[19,4,10],graphite)
 ]});

export const pallet=model({key:"pallet",pieces:[
 ...[0,46,92].map((x,i)=>b("runner_"+i,[x,0,0],[8,8,80],"#8C6A46")),
 ...[0,17,34,51,68].map((z,i)=>b("deck_"+i,[0,8,z],[100,6,12],oak)),
 ],regions:[support("load",[0,14,80],[100,80,95])]
});
// Pallet support is a load-bearing deck made of slats; stock boxes bridge slat gaps.
const wheel=geometry({key:"truck_wheel",size:[1,9,9],cellCm:1,palette:{T:"#3C4240",H:"#97A4A0"},operations:[
 slices("x",0,[
 "..TTTTT..",
 ".TTTTTTT.",
 "TTTTTTTTT",
 "TTTHHHTTT",
 "TTTHHHTTT",
 "TTTHHHTTT",
 "TTTTTTTTT",
 ".TTTTTTT.",
 "..TTTTT..",
 ])
]});
// For 18cm wheels adopt this map magnified 2x in Y/Z and width 5cm (1cm cell).
// Exact reusable wheel section below expressed as physical pieces for easy attachment.
export const handTruck=model({key:"hand_truck",pieces:[
 b("toe_plate",[5,4,14],[35,3,28],metal),
 b("upright_l",[7,12,10],[4,91,4],graphite),b("upright_r",[34,12,10],[4,91,4],graphite),
 b("handle",[7,103,10],[31,5,4],graphite),
 b("grip_l",[7,103,14],[4,5,10],"#536D60"),b("grip_r",[34,103,14],[4,5,10],"#536D60"),
 b("cross_low",[11,27,10],[23,4,4],metal),b("cross_high",[11,76,10],[23,4,4],metal),
 b("axle",[0,7,10],[45,4,4],metal),
 ...[0,39].flatMap((x,i)=>[
  b("wheel_"+i+"_center",[x,2,6],[6,14,12],graphite),
  b("wheel_"+i+"_lower",[x,0,8],[6,2,8],graphite),b("wheel_"+i+"_upper",[x,16,8],[6,2,8],graphite),
  b("wheel_"+i+"_front",[x,4,18],[6,10,2],graphite),b("wheel_"+i+"_back",[x,4,4],[6,10,2],graphite),
  b("wheel_"+i+"_hub",[i===0?-1:45,6,9],[1,6,6],metal),
 ])
]});
export const bench=model({key:"bench",pieces:[
 ...[8,132].flatMap((x,i)=>[b("foot_"+i,[x,0,3],[10,8,42],graphite),b("seat_support_"+i,[x,8,8],[10,34,32],graphite),b("back_support_"+i,[x,42,4],[10,44,6],graphite)]),
 ...[7,19,31].map((z,i)=>b("seat_"+i,[0,42,z],[150,5,10],oak)),
 ...[55,69].map((y,i)=>b("back_"+i,[0,y,5],[150,10,5],oak)),
 b("arm_l",[5,47,10],[5,18,30],graphite),b("arm_r",[140,47,10],[5,18,30],graphite),
]});
export const bin=model({key:"waste_bin",pieces:[
 b("plinth",[4,0,4],[37,5,37],graphite),
 b("base",[0,5,0],[45,5,45],pine),
 b("back",[0,10,0],[45,58,4],pine),b("left",[0,10,4],[4,58,41],pine),b("right",[41,10,4],[4,58,41],pine),
 b("front_lower",[4,10,41],[37,41,4],pine),b("opening_back",[4,51,30],[37,17,4],graphite),
 b("lid",[0,68,0],[45,5,45],graphite),b("lid_top",[3,73,3],[39,4,39],metal)
 ],regions:[face("front",[4,10,45],[37,41])],effects:[{region:"front",use:"detailing.text",parameters:{text:"BIN",origin_cm:[10,22],scale:1,color:cream}}]});
export const planter=model({key:"planter",pieces:[
 b("foot",[5,0,5],[45,4,45],"#8B7355"),b("base",[0,4,0],[55,4,55],"#A68864"),
 b("left",[0,8,0],[4,30,55],"#A68864"),b("right",[51,8,0],[4,30,55],"#A68864"),
 b("back",[4,8,0],[47,30,4],"#A68864"),b("front",[4,8,51],[47,30,4],"#A68864"),
 b("rim_l",[0,38,0],[5,4,55],"#C09D73"),b("rim_r",[50,38,0],[5,4,55],"#C09D73"),
 b("rim_b",[5,38,0],[45,4,5],"#C09D73"),b("rim_f",[5,38,50],[45,4,5],"#C09D73"),
 b("soil",[4,8,4],[47,28,47],"#584B39"),
 ...[[10,11,18],[31,13,28],[20,32,22]].flatMap(([x,z,h],i)=>[
  b("stem_"+i,[x!,36,z!],[3,h!,3],"#416746"),
  b("leaf_a_"+i,[x!-5,44,z!-3],[12,7,10],"#5E8B50"),
  b("leaf_b_"+i,[x!-2,49,z!],[10,6,12],"#7FA05D"),
  b("leaf_c_"+i,[x!,36+h!,z!-3],[8,5,8],"#A2B574")
 ])
]});
export const bollard=model({key:"bollard",pieces:[
 b("foot",[0,0,0],[18,4,18],graphite),b("post",[4,4,4],[10,80,10],"#DDA34D"),b("stripe",[4,55,4],[10,10,10],graphite),b("cap",[3,84,3],[12,4,12],graphite)
]});
// Use material band instead of overlapping post geometry for stripe; split post into lower/upper.
export const shoppingBasket=model({key:"shopping_basket",pieces:[
 b("base",[0,0,0],[42,2,26],pine),
 ...[[0,0],[39,0],[0,23],[39,23]].map(([x,z],i)=>b("post_"+i,[x!,2,z!],[3,22,3],pine)),
 ...[5,12,19].flatMap((y,i)=>[
  b("slat_f_"+i,[3,y,24],[36,3,2],pine),b("slat_b_"+i,[3,y,0],[36,3,2],pine),
  b("slat_l_"+i,[0,y,3],[2,3,20],pine),b("slat_r_"+i,[40,y,3],[2,3,20],pine)
 ]),
 b("rim_f",[0,24,24],[42,3,2],graphite),b("rim_b",[0,24,0],[42,3,2],graphite),b("rim_l",[0,24,2],[2,3,22],graphite),b("rim_r",[40,24,2],[2,3,22],graphite),
 b("handle_l",[1,27,11],[3,3,4],graphite),b("handle_r",[38,27,11],[3,3,4],graphite),b("handle_bar",[4,28,11],[34,2,4],graphite)
]});
