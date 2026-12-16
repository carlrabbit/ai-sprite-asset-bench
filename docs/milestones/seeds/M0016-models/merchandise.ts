// PLANNING SEED ONLY; each general family becomes its own portable library folder.
// These are physical shapes at 1 cm cells with print independent of occupancy.
import { defineModel, string, model, geometry, slices, fill, slot, type PieceInput, type RegionInput, type EffectInput, type Vec3 } from "ai-sprite-asset-bench/author";
const b=(key:string,minCm:Vec3,sizeCm:Vec3,material:string):PieceInput=>({key,minCm,sizeCm,material});
const panel=(id:string,p:Vec3,s:readonly[number,number]):RegionInput=>({id,kind:"planar_region",role:"exterior_surface",positionCm:p,sizeCm:s,stepCm:1});
const paint=(region:string,color:string,rect_cm:readonly number[]):EffectInput=>({region,use:"detailing.pattern",parameters:{kind:"fill",color,rect_cm}});
const print=(region:string,text:string,color:string,origin_cm:readonly[number,number],scale=1):EffectInput=>({region,use:"detailing.text",parameters:{text,color,origin_cm,scale}});

// Gable-top carton. X/Y section shown on each Z slice; top is y=21, bottom y=0.
// Solid body and roof sections express the folded carton, not merely a painted rectangle.
const cartonShape=geometry({key:"carton_shape",size:[8,22,8],cellCm:1,palette:{B:slot("body"),F:slot("fold")},operations:[
 fill(slot("body"),{from:[0,0,0],to:[7,16,7]}),
 fill(slot("body"),{from:[1,17,0],to:[6,17,7]}),
 fill(slot("body"),{from:[2,18,0],to:[5,18,7]}),
 fill(slot("body"),{from:[3,19,0],to:[4,19,7]}),
 fill(slot("fold"),{from:[3,20,0],to:[4,21,7]}),
]});
export const carton=defineModel({
 paper:string({default:"#F1E9CD"}),accent:string({default:"#638DAD"}),mark:string({default:"M"})
},p=>({materials:{body:p.paper,fold:"#DFD6BD"},geometry:[cartonShape],
 regions:[panel("front",[0,0,8],[8,17]),{...panel("side",[8,0,8],[8,17]),quarterTurns:[0,1,0]}],
 effects:[paint("front",p.accent,[0,0,8,5]),paint("front",p.accent,[0,14,8,17]),print("front",p.mark,p.accent,[1,6]),
 paint("side",p.accent,[0,0,8,4]),{region:"side",use:"detailing.pattern",parameters:{kind:"stripes",axis:"v",width_cm:1,period_cm:2,rect_cm:[1,6,7,13],color:"#8E8876"}}]
}));

const bottleBody=[
 "..BBBB..",".BBBBBB.","BBBBBBBB","BBBBBBBB","BBBBBBBB","BBBBBBBB",".BBBBBB.","..BBBB.."
];
const shoulder=[
 "........","..BBBB..",".BBBBBB.",".BBBBBB.",".BBBBBB.",".BBBBBB.","..BBBB..","........"
];
const neck=[
 "........","........","..BBBB..","..BBBB..","..BBBB..","..BBBB..","........","........"
];
const cap=[
 "........",".CCCCC..",".CCCCC..",".CCCCC..",".CCCCC..",".CCCCC..","........","........"
];
const bottleShape=geometry({key:"bottle_shape",size:[8,26,8],cellCm:1,palette:{B:slot("body"),C:slot("cap")},operations:[
 slices("y",[0,16],bottleBody),slices("y",[17,19],shoulder),slices("y",[20,23],neck),slices("y",[24,25],cap)
]});
export const bottle=defineModel({
 body:string({default:"#536A49"}),cap_color:string({default:"#DCD2B8"}),label:string({default:"#E9DAB5"}),accent:string({default:"#A84633"})
},p=>({geometry:[bottleShape],materials:{body:p.body,cap:p.cap_color},
 regions:[panel("front_label",[2,3,8],[4,12]),{...panel("back_label",[6,3,0],[4,12]),quarterTurns:[0,2,0]}],
 effects:[paint("front_label",p.label,[0,0,4,12]),paint("front_label",p.accent,[0,2,4,5]),paint("front_label","#F3E9CE",[1,6,3,10]),
 paint("back_label",p.label,[0,0,4,12]),{region:"back_label",use:"detailing.pattern",parameters:{kind:"stripes",axis:"v",color:"#786F5C",width_cm:1,period_cm:2,rect_cm:[0,2,4,10]}}]
}));

export const cerealBox=defineModel({
 paper:string({default:"#E9C07C"}),accent:string({default:"#A84B32"}),mark:string({default:"O"})
},p=>({pieces:[b("box",[0,0,0],[16,28,7],p.paper)],regions:[
 panel("front",[0,0,7],[16,28]),{...panel("back",[16,0,0],[16,28]),quarterTurns:[0,2,0]},
 {id:"top",kind:"planar_region",role:"exterior_surface",positionCm:[0,28,7],sizeCm:[16,7],stepCm:1,frame:{up:"+y",front:"+z"}}
 ],effects:[
 paint("front",p.accent,[0,0,16,6]),paint("front","#F0DFC0",[2,8,14,19]),print("front",p.mark,p.accent,[5,10]),
 paint("front",p.accent,[0,23,16,28]),{region:"front",use:"detailing.pattern",parameters:{kind:"rows",origin_cm:[4,8],rows:[".AAAAAA.","AA....AA","A......A"],symbols:{A:"#9B7249"}}},
 paint("back","#EEE5CE",[2,4,14,24]),{region:"back",use:"detailing.pattern",parameters:{kind:"stripes",axis:"v",color:"#7D745D",width_cm:1,period_cm:3,rect_cm:[3,7,13,22]}},
 paint("top","#9A8059",[0,3,16,4])
]}));

const appleMiddle=["..AAAA..",".AAAAAA.","AAAAAAAA","AAAAAAAA","AAAAAAAA","AAAAAAAA",".AAAAAA.","..AAAA.."];
const appleShoulder=["........","..AAAA..",".AAAAAA.",".AAAAAA.",".AAAAAA.",".AAAAAA.","..AAAA..","........"];
const appleBase=["........","........","..AAAA..","..AAAA..","..AAAA..","..AAAA..","........","........"];
const appleShape=geometry({key:"apple_shape",size:[8,10,8],cellCm:1,palette:{A:slot("skin")},operations:[
 slices("y",0,appleBase),slices("y",1,appleShoulder),slices("y",[2,5],appleMiddle),slices("y",6,appleShoulder),slices("y",7,appleBase),
 fill("#6D4D35",{from:[3,8,3],to:[3,9,3]}),fill("#487440",{from:[4,8,3],to:[6,8,4]})
]});
export const apple=defineModel({skin:string({default:"#B84937"})},p=>({materials:{skin:p.skin},geometry:[appleShape]}));
const orangeShape=geometry({key:"orange_shape",size:[8,8,8],cellCm:1,palette:{A:slot("skin")},operations:[
 slices("y",0,appleBase),slices("y",1,appleShoulder),slices("y",[2,5],appleMiddle),slices("y",6,appleShoulder),slices("y",7,appleBase)
]});
export const orange=defineModel({skin:string({default:"#E6A047"})},p=>({materials:{skin:p.skin},geometry:[orangeShape]}));
// Carrot lies horizontally (tip +Z), body narrows progressively. Stem green is actual geometry.
const carrotShape=geometry({key:"carrot_shape",size:[8,6,23],cellCm:1,operations:[
 fill("#D9823B",{from:[2,0,5],to:[5,3,11]}),fill("#E59746",{from:[2,0,12],to:[4,2,17]}),fill("#C97035",{from:[3,1,18],to:[4,2,21]}),fill("#C97035",{from:[3,1,22],to:[3,1,22]}),
 fill("#4E7847",{from:[3,1,0],to:[4,2,5]}),fill("#638C4C",{from:[1,2,1],to:[2,3,5]}),fill("#3D6F40",{from:[5,2,2],to:[6,4,5]})
]});
export const carrot=model({key:"carrot",geometry:[carrotShape]});
const potatoShape=geometry({key:"potato_shape",size:[8,6,10],cellCm:1,operations:[
 fill("#AB8153",{from:[2,0,2],to:[5,0,7]}),fill("#C09C68",{from:[1,1,1],to:[6,4,8]}),fill("#B28C5A",{from:[0,2,2],to:[7,3,7]}),fill("#BFA16D",{from:[2,1,0],to:[5,3,9]}),fill("#CCAD77",{from:[2,5,3],to:[5,5,7]})
]});
export const potato=model({key:"potato",geometry:[potatoShape]});
// Broad layered leaves around compact pale heart; stepped tiers leave distinct lobes.
const lettuceShape=geometry({key:"lettuce_shape",size:[14,12,14],cellCm:1,operations:[
 fill("#416F46",{from:[3,0,3],to:[10,2,10]}),
 fill("#527E49",{from:[1,3,3],to:[12,5,10]}),fill("#608C50",{from:[3,3,1],to:[10,5,12]}),
 fill("#497744",{from:[0,5,4],to:[4,7,9]}),fill("#78A35D",{from:[9,5,3],to:[13,8,8]}),
 fill("#658F4B",{from:[4,5,9],to:[10,8,13]}),fill("#7CA85C",{from:[3,5,0],to:[8,8,4]}),
 fill("#94B56A",{from:[3,6,3],to:[10,9,10]}),fill("#B0C983",{from:[5,10,4],to:[8,11,9]})
]});
export const lettuce=model({key:"lettuce",geometry:[lettuceShape]});

const loafShape=geometry({key:"loaf_shape",size:[22,12,10],cellCm:1,operations:[
 fill("#B77D3F",{from:[1,0,1],to:[20,1,8]}),fill("#C79554",{from:[0,2,0],to:[21,7,9]}),
 fill("#D6AA69",{from:[1,8,1],to:[20,9,8]}),fill("#E0B97B",{from:[2,10,2],to:[19,11,7]})
]});
export const loaf=model({key:"loaf",geometry:[loafShape],regions:[
 {id:"crown",kind:"planar_region",role:"exterior_surface",positionCm:[2,12,8],sizeCm:[18,6],stepCm:1,frame:{up:"+y",front:"+z"}},
 {...panel("cut_face",[22,2,10],[10,6]),quarterTurns:[0,1,0]}
 ],effects:[
 {region:"crown",use:"detailing.pattern",parameters:{kind:"stripes",axis:"u",width_cm:1,period_cm:5,color:"#A96B37"}},
 paint("cut_face","#E8C994",[1,1,9,5])
]});
export const chilledTray=defineModel({contents:string({default:"#C88176"})},p=>({pieces:[
 b("tray",[0,0,0],[18,1,12],"#353D3D"),b("contents",[1,1,1],[16,3,10],p.contents),
 b("front_rim",[0,1,11],[18,3,1],"#353D3D"),b("back_rim",[0,1,0],[18,3,1],"#353D3D"),b("left_rim",[0,1,1],[1,3,10],"#353D3D"),b("right_rim",[17,1,1],[1,3,10],"#353D3D"),
 ],regions:[{id:"lid_print",kind:"planar_region",role:"exterior_surface",positionCm:[1,4,11],sizeCm:[16,10],stepCm:1,frame:{up:"+y",front:"+z"}}],
 effects:[paint("lid_print","#E7DFCF",[1,1,7,5]),{region:"lid_print",use:"detailing.pattern",parameters:{kind:"stripes",axis:"u",width_cm:1,period_cm:2,color:"#5D5C52",rect_cm:[2,2,6,4]}}]
}));
export const stockBox=defineModel({
 paper:string({default:"#AC8B61"}),mark:string({default:"F"})
},p=>({pieces:[b("cardboard",[0,0,0],[40,30,30],p.paper)],regions:[
 panel("front",[0,0,30],[40,30]),
 {id:"top",kind:"planar_region",role:"exterior_surface",positionCm:[0,30,30],sizeCm:[40,30],stepCm:1,frame:{up:"+y",front:"+z"}}
 ],effects:[
 paint("front","#E7DFCD",[4,13,17,23]),print("front",p.mark,"#575446",[8,14]),paint("top","#C0A079",[18,0,22,30]),
 {region:"top",use:"detailing.pattern",parameters:{kind:"stripes",axis:"v",width_cm:1,period_cm:15,color:"#927450"}}
]}));

// Portability: carton, bottle, cereal, apple, orange, carrot, potato, lettuce, loaf, tray,
// shipping case are separate assets (geometry/model/manifest as appropriate). Shared map
// constants above illustrate similar fruit shape only; copy into a narrow fruit family if genuinely
// shared, not a generic product factory. Existing drink_can used unchanged with local parameters.
