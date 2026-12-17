# M0018 planner motion seeds — 2026-12-17

Use actual selected sources, not newly designed geometry. Units m/s/degrees except jointRig rows in cm. +Y up, +Z forward. These are reviewed source-level sketches, not executed native evidence. Adapt numerical parameters on measured evidence; no framework changes.

## Accident: single gondola and one bottle

Selected Haiku gondola at library/model/grocery_gondola/model.ts (gondola), default 1.00 x 1.60 x .90 m; Luna bottle at library/model/capped_drink_bottle/model.ts (bottle), .08 x .26 x .08 m. Bottle has asymmetric localized front/back labels. Empty gondola except one bottle on front2 (board y .95–.98, z .48–.86; lip y .98–1.01, z .84–.86; next board underside y1.30). Start bottle centered x .50, bottom y .98, center z .70; top y1.24, clear .06. Tip toward +Z around front plinth edge at z .90, x axis. Do not rotate about asset center or sink through floor. Keep the original geometry and appearance.

Use one root per asset, root at actual geometry origin [0,0,0], explicit translation to compensate desired pivot. Alternatively use jointRig pivot directly and bind all geometry, after checking rest transform. For positive X rotation theta, R(y,z)=(y cos-z sin,y sin+z cos). Gondola root translation (0,.90 sin(theta),.90*(1-cos(theta))) with positive angle. Derive from P-RP: P=(0,0,.90), RP=(0,-.90 sin,.90 cos), hence positive translation above and positive angle. At 90° all original z<=.90 gives world y>=0, highest point extends to z2.50. Fixed edge P remains fixed. Note the side rests on plinth edge at 90°; no exaggerated rebound through floor.

Time sequence: 0–.15 hold; .15–.65 accelerate to 35°; .65–1.15 continue to 90°; 1.15–1.25 tiny rebound to 88° then settle 90° at 1.40; hold to 2.2. Use smooth monotone interpolation or Hermite with matching velocity at .65, e.g. smoothstep over .15–1.15 with release at its 35° crossing (approximately .575 s); prefer explicit .65 release with piecewise cubic matched slope. No need to impose exact physics. For seed choose theta(t)=90*smoothstep((t-.15)/1.0), release at t=.65 (45°). Rebound optional, not needed if final impact reads well.

Bottle slides outward relative to shelf from z=.70 to .90 center by release, climbs the 3cm rail with a small authored lift. Start center y1.11, z.70; at t=.45 center z .78, y1.11; at .53 center z .81, y1.15; at .65 center z .91, y1.15. Keep upright relative to shelf until release; check full bottle corners against upper board and rail (top at 1.28 <1.30). At release center world Y=1.15*cos45-(.91-.90)*sin45=.8061, Z=.90+1.15*sin45+(.91-.90)*cos45=1.7202. The bottle is beyond rail, with rear face z .87 > .86. Before release use local trajectory with lift beginning before front face crosses z .84; sample collision at intermediate times. Bottle rotates with shelf until release; after release independently tumbles toward +Z. Choose outward speed 2.8 m/s (stylized kick from sliding/tipping, not strict dynamics), initial vertical velocity -0.5 m/s, gravity 9.81. First ground contact solve earliest t where centerY equals rotated geometry support radius h(theta)=.13*abs(cos theta)+.04*abs(sin theta). Use actual voxel corners for refinement. Set theta=45+240*dt degrees; sampled first contact dt .3302 s, z~2.645, ahead of gondola sweep. After contact use small bounce .06–.09 m peak above support, continuing outward ~.18–.25 m, damp rotation toward 90° and settle on side, center y=.04. Keep final bottle z>=2.80 to avoid gondola (max z2.50). Do not use a floor mesh unless needed for separate review; ground plane is y=0. Hold both through 2.2 s. Events release, bottle impact, gondola impact, settle. No extra products.

Concrete TS seed for rigid transforms (adapt actual imports, key naming and sample schedules):
```ts
import { animation, composition, instance, jointRig, physicalAsset, rotate, translate, smoothstep, type Vec3, type KeyInput } from "ai-sprite-asset-bench/author";
import { gondola } from "../../library/model/grocery_gondola/model";
import { bottle } from "../../library/model/capped_drink_bottle/model";
const gRig=jointRig({key:"gondola_rigid",joints:[["root",null,[0,0,0]]]});
const bRig=jointRig({key:"bottle_rigid",joints:[["root",null,[0,0,0]]]});
const shelf=physicalAsset({key:"falling_gondola",model:gondola,rig:gRig});
const product=physicalAsset({key:"falling_bottle",model:bottle,rig:bRig});
const rad=(a:number)=>a*Math.PI/180;
const rx=(v:Vec3,a:number):Vec3=>[v[0],v[1]*Math.cos(rad(a))-v[2]*Math.sin(rad(a)),v[1]*Math.sin(rad(a))+v[2]*Math.cos(rad(a))];
const sub=(a:Vec3,b:Vec3):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const add=(a:Vec3,b:Vec3):Vec3=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const pivot:Vec3=[0,0,.90], center:Vec3=[.04,.13,.04];
const angle=(t:number)=>90*smoothstep((t-.15)/1);
const shelfAt=(v:Vec3,t:number)=>add(pivot,rx(sub(v,pivot),angle(t)));
const rootAt=(c:Vec3,a:number)=>sub(c,rx(center,a));
const radius=(a:number)=>.13*Math.abs(Math.cos(rad(a)))+.04*Math.abs(Math.sin(rad(a)));
const release=.65, c0=shelfAt([.50,1.15,.91],release);
const flight=(dt:number):Vec3=>[c0[0],c0[1]-.5*dt-4.905*dt*dt,c0[2]+2.8*dt];
const tumble=(dt:number)=>45+240*dt;
// Bisection first ground contact on [0,.5] after checking sign and first crossing.
// Generate ordinary explicit sampled tracks at 60 Hz plus exact phase boundaries.
// Before release c=shelfAt(localCenter,t), a=angle(t); after release c=flight(dt), a=tumble(dt).
// After impact use a continuous damped bounce/settle curve c.y=radius(a)+bounceHeight.
// root translation = rootAt(c,a); root rotation = [a,0,0].
// shelf translation = sub(pivot,rx(pivot,angle(t))); rotation=[angle(t),0,0].
// Both clips duration 2.2, loop false; composition instances at origin, play start 0.
```
Check actual native transformed plinth edge stays within 2 mm, gondola floor clearance >= -2 mm; bottle shelf contact before slide, rail clearance, release continuity <= 3 mm and <=2° across matching boundary, no floor penetration beyond 2 mm, final bottle side stable, separation from gondola after release (sample actual occupied boxes at closest approach). Validate label follows bottle. Render side/oblique and front as useful, at 64–96 pixels/m for bottle legibility; no per-frame manual review.

## Running: unchanged worker

Import worker and humanoidRig from library/model/humanoid/rig.ts, LEG and levelFoot from productions/motion_reference/humanoid.ts. Actual 22-joint contract and geometry remain unchanged. D=.72s, duty=.38, halfStroke=.28m, lift=.32m, left phase 0, right .5. Nominal speed 2.047 m/s, moderate jog. Two flight intervals .38–.50 and .88–1 (86.4ms each). Pelvis drop=-.13-.045*cos(4π*(p-.19)); lowest at midstance, highest midflight. Sampled 2000 phases with unpitched feet: hip-target distance .295–.7624m vs available .7963m, margin .0339m. This is a geometric envelope, not native IK proof. Use forward trunk lean +12° about X (upper body points +Z), distribute lower_spine +7, chest +5; head -10 compensation. Opposed arms upper_arm X=35*cos(2πf)-5, forearm X=-65+15*cos(2πf), small chest yaw ±4 and roll ±2; no pelvis rotation initially (preserves leg plane). Running should read as active propulsion and recovery, not fast walk. Foot pitch negative at heel strike (toe up), positive at toe-off, neutral midstance. Use small initial pitch (-8°,0,+15°) and compensate actual shoe geometry: foot and toe rest corners relative ankle y[-.09,.03], z[-.06,.21]; min rotated y = min(y cos - z sin). Ankle Y = -minY + swing lift. Toe local neutral initially. This ensures horizontal floor contact at stance and clearance in swing. The same 2,000-phase calculation with the pitched conservative shoe envelope gives maximum distance .75655m, margin .03976m. Adjust hip drop/stride if actual native envelope consumes margin. Validate actual stance contact point world slip, not only ankle; modest pitch changes alter contact point, allow measured local roll. In flight both shoes visibly clear floor; no plant constraint on in-place clip.

```ts
import { animation, cyclePhase, periodicKeys, stepOffset, stepBreakpoints, reach, rotate, translate, type Vec3 } from "ai-sprite-asset-bench/author";
import { humanoidRig, worker } from "../../library/model/humanoid/rig";
import { LEG, levelFoot } from "../motion_reference/humanoid";
export { worker };
const D=.72, step={duty:.38,halfStroke:.28,lift:.32};
const offsets={left:0,right:.5} as const;
const tau=2*Math.PI;
const drop=(p:number)=>-.13-.045*Math.cos(2*tau*(p-.19));
const pitch=(f:number)=>f<.19?-8*(1-f/.19):f<.38?15*(f-.19)/.19:15-23*(f-.38)/.62;
const groundY=(a:number)=>-Math.min(...[-.09,.03].flatMap(y=>[-.06,.21].map(z=>y*Math.cos(a*Math.PI/180)-z*Math.sin(a*Math.PI/180))));
const keys=(fn:(p:number)=>Vec3)=>periodicKeys(D,{samples:48,breakpoints:Object.values(offsets).flatMap(o=>stepBreakpoints(step.duty,o))},fn);
const side=(s:"left"|"right")=>{
 const f=(p:number)=>cyclePhase(p+offsets[s]);
 const ankle=(p:number)=>{const [dy,dz]=stepOffset(f(p),step);return [groundY(pitch(f(p)))+dy,dz] as const;};
 return [
 reach(s+"_leg","asset",keys(p=>[s==="left"?LEG.footX:-LEG.footX,...ankle(p)])),
 rotate(s+"_foot",keys(p=>[levelFoot(drop(p),ankle(p),pitch(f(p))),0,0])),
 rotate(s+"_upper_arm",keys(p=>[35*Math.cos(tau*f(p))-5,0,0])),
 rotate(s+"_forearm",keys(p=>[-65+15*Math.cos(tau*f(p)),0,0])),
 ];
};
export const run=animation({key:"humanoid_run",contract:humanoidRig.contract,duration:D,loop:true,tracks:[
 translate("pelvis",keys(p=>[0,drop(p),0])),
 rotate("lower_spine",keys(()=>[7,0,0])),
 rotate("chest",keys(p=>[5,4*Math.cos(tau*p),2*Math.sin(tau*p)])),
 rotate("head",keys(()=>[-10,0,0])),
 ...side("left"),...side("right")
]});
```
Check actual native IK residual <=2mm, limb lengths invariant <=1mm, loop joint positions <=1mm and rotation gap <=.01rad, stance ground clearance within 3mm at sampled contacts, no ground penetration beyond 3mm, flight both feet >1cm at midflight, knee forward bend, stance ankle slip after nominal translation <=5mm away from pitch transitions; assess actual contact roll separately. Sample phase transitions, midstance, midswing, midflight and intermediate keys. Use existing inspection helpers. If simple pitch compensation fails due to native plane differences, adjust source tracks using actual joint axes; no orientation IK extension. Review side/front/oblique APNG at 24–30fps, color/depth registered. Use existing profile as starting point. Planner visual review determines final convincing motion.

## Verification boundaries
The seeds are ordinary TS sketches and analytic calculations, not a second solver or validated product code. Numerical checks on actual native geometry/poses are authoritative. Reuse existing CLI and owned host; one launch where feasible. Record focused adaptations and limitations, no new framework helpers unless purely local source functions.
