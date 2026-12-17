# M0017 A2 — Reference rig, geometry and motion design seed

**Planner-owned seed, 2026-12-17.** Read with [M0017](../M0017-articulated-physical-assets-and-animation.md). Concrete initial designs, not additional hard-coded framework requirements or final artwork. This supplies quality-critical starting data, source ownership, executable numerical oracles and TS construction examples. The implementer adapts the examples to the integrated physical API and actual native behavior; no unreviewed skeleton or generic animation engine redesign. No external asset/motion data. Numerical reach envelopes below were sampled separately by planning, not run through Blockbench; the actual FABRIK solution, contact orientation, joint geometry and artistic quality remain to be checked.

## 1. Coordinate, source and geometry conventions

Canonical +Z forward, +Y up, anatomical left +X and right -X. In these tables all coordinates/dimensions are **centimeters in the asset rest frame**, converted to meters for rig and animation declarations. All joint rest orientations are identity in the initial seed: a joint's local position is its listed point minus its parent's listed point; nonidentity variants use general inverse-parent rigid transforms. Root at ground. Bones are pivots, not boxes; only appearance is voxel geometry. No quantization of animated transforms.

Use these tables as ordinary local TS data, not a second file format. An asset-local helper may turn the joint rows into existing `rigContract` and `rig` functions. Physical geometry uses existing models, placements, slots and detailing as M0017 integrates them. Pick sensible material slots and reuse static parts: no geometry directly derived from production pixel scale. Keep rig contract, concrete rig, physical geometry/appearance and motion modules independently reusable. Bind physical components/subtrees by explicit names to joints, not guessed path semantics. Rest boxes below are half-open min/max. Where a limb is inclined, fill a 1 cm voxel volume with stepped/tapered cross sections along the joint-to-joint center line (or similarly economical normal physical pieces). This is authoring geometry, not procedural revoxelization during animation. Overlap adjoining part solids slightly around joints (1–3 cm depending diameter), keep distinct moving parts and no detached seams. Do not duplicate every joint into its own render partition.

Example rig declaration construction (uses existing API; TypeScript sketch not executed; use actual imported types/schema):

```ts
import { rig, rigContract } from "ai-sprite-asset-bench/author";
type Vec = [number, number, number];
type Joint = { name: string; parent: string | null; cm: Vec };
const sub = (a: Vec, b: Vec): Vec => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
const m = (a: Vec): Vec => [a[0]/100,a[1]/100,a[2]/100];
// Expand side rows explicitly with shared loop: left s=+1, right s=-1.
const makeBones = (rows: readonly Joint[]) => {
  const p = new Map(rows.map(j => [j.name, j.cm]));
  return {
    contract: rows.map(({name,parent}) => ({name,parent})),
    concrete: rows.map(j => ({name:j.name, position:m(j.parent===null
      ? j.cm : sub(j.cm, p.get(j.parent)!))})),
  };
};
// rigContract({key, bones: built.contract, anchors, chains})
// rig({key, contract, bones: built.concrete, anchors: localFrames, chains: assetPoles})
```

Anchor positions are *joint-local*, poles are *asset-space*. Validate named member closure and actual rest/pivot locations independently, not against the same lowering code.

## 2. Humanoid reference — 22 joints

Adult worker, ~175 cm, proportionate stylized anatomy, no individual fingers. Stable contract `humanoid_reference` or locally equivalent stable name. Keep a separate concrete rig and two appearances; first variants use identical rig/clip source, e.g. green work shirt and navy jacket with different sleeves/shoes. A proportion variant (shorter limbs or slightly different stature) uses exact contract with separately evaluated clip and explicit target adaptation if needed; not an invisible rescaling or requirement for general retargeting. Reference joint points:

| Bone | Parent | X, Y, Z cm |
|---|---|---|
| root | — | 0,0,0 |
| pelvis | root | 0,88,0 |
| lower_spine | pelvis | 0,102,0 |
| chest | lower_spine | 0,124,0 |
| neck | chest | 0,145,0 |
| head | neck | 0,153,0 |

For **each** side expand prefix `left_` or `right_`, s=+1 or -1. These 8 joints per side plus central 6 yield 22.

| Side bone | Parent | X, Y, Z cm |
|---|---|---|
| clavicle | chest | s*6,139,0 |
| upper_arm | side clavicle | s*20,142,0 |
| forearm | side upper_arm | s*24,114,-2 |
| hand | side forearm | s*22,88,2 |
| thigh | pelvis | s*10,88,0 |
| shin | side thigh | s*10,47,5 |
| foot | side shin | s*10,9,0 |
| toe | side foot | s*10,4,12 |

Chains: `left_arm/right_arm` root upper_arm end hand; poles (s*45,115,-32) cm for back/out elbow bias (adjust pole using observed bend side). `left_leg/right_leg` root thigh end foot; poles (s*10,47,48) cm so knees bend +Z in the sagittal plane. No zero-length chain segments. Anchors on each hand `*_grip` local (0,-6,2) cm and `*_wrist` local origin; foot `*_sole` local (0,-9,4) and `*_ankle` origin, toe `*_toe_tip` local (0,-4,9). Root forward origin/+Z; head optional look anchor (0,10,9). Anchor frames default identity; design meaningful oriented grip if wanted, not an IK orientation constraint.

Geometry rest seed (adjust proportions and contour visually after planner review; preserve meaningful interfaces):
- Pelvis: main roughly X[-15,15], Y[81,99], Z[-10,9]; torso lower X[-14,14], Y[97,125], Z[-9,10]; chest X[-18,18], Y[119,145], Z[-11,11]. Taper stepped waist and shoulder/chest; split lower torso/chest at overlapping seam, no detached stack. Belt around Y[91,96]. Neck X[-5,5], Y[143,155], Z[-5,5]. Head X[-9,9], Y[151,175], Z[-9,10], with stepped hair/head corners, face +Z eyes at Y~164 and small nose. Geometry should read as character not test-fixture blocks; neutral skin warm #C99C76, dark hair #51402E, trousers desaturated charcoal #46566A, work shirt #557C68, jacket alternative #3E5978. Existing material/detail slots, no external texture.
- Clavicle shoulders can be mostly covered by chest geometry; optionally small shoulder cap follows side clavicle. Upper arm center line shoulder→elbow, width/depth ~10/10 cm taper to 8/8; forearm ~8/8→6/7; hand centered on wrist extending down ~14 cm, 8×14×7 cm, thumb silhouette one rigid protrusion if useful. Short sleeves separate appearance layer on upper arm, jacket sleeves follow corresponding forearm. Keep elbow cross section and joint cap overlapping slightly.
- Thigh hip→knee, width/depth 15/14 taper to 10/10; shin knee→ankle 10/10 taper 7/8; shoes from ankle x±5 cm, Y[0,12], Z[-6,13]; toe child X±5, Y[0,7], Z[10,21], overlap at break. Sole thickness ~2 cm dark sole, toe box stepped. Shape footwear to preserve visible floor contact, not generic floating cube. Legs/body share coherent physical scale. Layers e.g. body/base, shirt/jacket, trousers, shoes, hair; group independent apparel logically, not one output per bone.
- Bind explicit nodes pelvis, lower_spine, chest, neck/head, each upper_arm/forearm/hand, thigh/shin/foot/toe; all nested cuffs, soles, patches etc inherit correct bone. Whole assembly has meaningful root footprint around both soles, rest geometry bounds truthful. Use physical source and localized detail rather than duplicate low-level authored geometry for animation.

### Humanoid walk motion

In-place slow purposeful walk, cycle D=1.00 s, left phase 0, right phase 0.5. Common gait parameters below: stance fraction .62, half stroke A=.20 m, ankle lift L=.10 m. Foot centers x=±.10, rest ankle Y=.09 and Z=0. Pelvis translation in meters [0, -.050+.008*cos(4πp), 0]. This slight lowered walking posture keeps IK reach feasible; root remains stationary. No pelvis yaw in initial numeric seed (it would alter hip trajectories; add small yaw only if checked). Chest/shoulder counter-yaw ±3°, modest chest roll ~2°, head counter-rotation 1–3°, keep gaze forward. Opposed arm swing (no arm IK during walk): side upper_arm X angle +18*cos(2πf) degrees, where f is same-side foot phase, positive X swings downward arm backward in +Z-facing rig. Forearm modest negative X bend around -10° with 6° variation, hand neutral. Separate secondary tracks, not all limbs swinging synchronously.

A phase starts with foot forward, moving backward along ground in stance; return with lift during swing. At 0/0.5 left/right alternate, phase duty >0.5 gives double support. Nominal travel speed 2A/(D·duty)=.645 m/s; this is a slow walk, not a run. At stance start ankle Z=A; at phase .62 Z=-A; mid-swing Y=.19, Z≈0, swing then lands at forward end. Root in-place means the stance foot moves backward in asset space; only after adding nominal travel is it approximately stationary in world. Do not impose a fixed world plant throughout an in-place standalone walk clip.

**Sole orientation:** positional IK solves thigh and shin, not desired orientation of the foot. The simple planar human seed allows ordinary FK compensation on the foot. Given hip H, desired ankle A, link lengths L1/L2 and +Z pole, in the YZ plane use u=(A-H)/d, knee K=H+a*u+b*n with a=(L1²-L2²+d²)/(2d), b=sqrt(max(0,L1²-a²)), n the perpendicular toward +Z (select sign by pole). World shin rotation about X is angle of actual K→A minus angle of rest K0→A0 under convention atan2(-dz,-dy); foot local X = desired world pitch minus world shin rotation (all rig rest orientations zero). Validate actual native world axes and sole position, not this formula alone; keep stance pitch near horizontal and toe-off/heel strike subtle (initial pitch zero for stance, swing optional ~±8°). This helper supplies FK key values, not a replacement IK solver or new orientation constraint. If actual native solved plane differs, inspect numeric parent axes at sparse keys and adapt authored foot offsets. Foot/toe geometry and sole contact matter, not ankle alone. Check elevations with independent transformed sole and toe anchors/rest local points; adapt target Y to account for geometry if needed. No automatic broad collision detection.

## 3. Quadruped reference — 29 joints

Medium dog-like animal, not generic four identical humanoid limbs. All rest points cm; torso extends along Z. Hindquarters narrower than ribcage, visible fore/hind anatomical differences, tapered head/muzzle, tail and ears. Start centered on stationary root. 13 central/secondary joints + 8 fore + 8 hind = 29.

| Bone | Parent | X,Y,Z cm |
|---|---|---|
| root | — | 0,0,0 |
| pelvis | root | 0,55,-26 |
| lower_spine | pelvis | 0,57,-12 |
| chest | lower_spine | 0,59,15 |
| neck | chest | 0,61,31 |
| head | neck | 0,67,43 |
| jaw | head | 0,63,49 |
| tail_base | pelvis | 0,57,-39 |
| tail_mid | tail_base | 0,60,-53 |
| tail_tip | tail_mid | 0,66,-66 |
| left_ear | head | 7,74,43 |
| right_ear | head | -7,74,43 |
| muzzle | head | 0,65,56 |

For each side (s ±1), expand `left_*`/`right_*`:

| Bone | Parent | X,Y,Z cm |
|---|---|---|
| scapula | chest | s*7,60,20 |
| fore_upper | side scapula | s*9,59,25 |
| fore_lower | side fore_upper | s*9,35,21 |
| fore_paw | side fore_lower | s*9,6,25 |
| hind_thigh | pelvis | s*10,55,-26 |
| hind_shin | side hind_thigh | s*10,35,-13 |
| hind_hock | side hind_shin | s*10,16,-28 |
| hind_paw | side hind_hock | s*10,6,-22 |

Chains `*_foreleg` root fore_upper end fore_paw, pole (s*9,34,-8) (fore elbow bends rearward); `*_hindleg` root hind_thigh end hind_paw, pole (s*10,35,7) (stifle forward, hock rear). The latter is 3 segments, not a two-link human leg. Native position-only FABRIK can choose another shape; preserve the rearward hock profile and forward stifle using verified rest bias/pole/target choices, check actual joint inequalities at stance (stifle forward of hip, hock rear of stifle), actual signed segment orientations and paw positions. If native long-chain behavior does not sustain anatomy, a reasonable local fallback is two-link thigh→hock IK with a derived hock target above/behind paw and authored terminal hock rotation to reach paw, or explicitly authored hind FK with measured paw error; establish meaningful canine IK and check actual results, do not introduce a new native solver. No assumed support for arbitrary joint-angle limits. Paw origins/anchors `*_fore_sole`, `*_hind_sole` local (0,-6,2); optional forward head/nose on muzzle local (0,0,8).

Geometry: roughly 0.63 m shoulder height, neck heads up ~0.82 m overall; nose Z~64, rump Z~-39 (body ~1.03 m nose-to-rump, excluding tail). Slightly larger than original illustrative .7–.9 m, retain these coherent proportions or adjust all together. Pelvis box X±12, Y[43,64], Z[-39,-13]; waist X±9, Y[44,64], Z[-17,5]; chest X±14, Y[38,66], Z[-2,30] tapered toward shoulder. Neck narrows from ~20 cm width/depth to 13 cm up/forward (Z[23,44]); head X±10, Y[57,76], Z[37,55], stepped snout X±7 Y[60,70] Z[50,64], dark nose end, eye patches, small jaw seam. Ears may be floppy/tapered 7–9 cm tall, linked at ear pivots; muzzle joint may remain rigid or small secondary motion only. Tail 3 segments with base diameter ~7 cm taper to ~3 cm. Fore upper width/depth ~8/10 taper 6/7, lower ~6/6→4/5; hind thigh thicker ~11/12 taper 7/8, shin ~7/8→5/6, hock ~5/5, toes/paws 7×7×11 cm, Y[0,8], Z=paw Z-4 to +7. Stepped contours and overlaps at anatomical joints; avoid four straight identical legs. Warm brown coat #9E744F, cream chest/muzzle #DBBE91, dark nose #302A26 and optional separate collar geometry bound neck. Use fur regions/slots for locally authored coloring, not dense checker noise. Partitions body/coating/optional collar as meaningful; no per-bone atlas split.

### Quadruped walk motion

D=1.10 s, duty .65, A=.13 m, fore lift .06, hind .07. Strike phases: left hind 0; left fore .25; right hind .5; right fore .75. With the helper's f=phase(p+offset), use offsets 0, -.25, -.5, -.75 respectively (equivalent 0,.75,.5,.25). This is a lateral-sequence four-beat walk, not accidental trot. Fore target centers x=±.09, Y=.06 Z=.25; hind x=±.10, Y=.06 Z=-.22. Apply same shared trajectory function. Pelvis translation [0,-.030+.004*cos(4πp),0] moves all central limbs via hierarchy; stationary root. Chest/neck/head FK very modest counter motion (1–3°), tail base yaw ±6°, tail mid ±8° phase lag .12, tip ±10° lag .24, ears 1–3° optional. First checks hold torso rotations off the fore chain until basic stride is proven; add secondary rotations and recheck targets. Nominal speed .26/(1.1*.65)=.364 m/s. Initial fore/hind stance target heights assume the paw is horizontal; author per-paw rest/orientation compensation where needed using measured native solved parent rotations or planar seed, not broad orientation IK. For three-segment hind chain check actual lower-leg articulation; if underdetermined adjust target amplitude/pelvis/pole/rest bias only on numeric evidence. Paws should not float, move through ground or flick sideways, and the rear leg should read as canine, not reverse human knee.

## 4. Shared procedural seed (motion authoring)

Illustrative ordinary TS pure sampling helper. Use existing `reach`, `rotate`, `translate` and `animation`; no new expression eval inside Blockbench. Required source helpers are reusable; spelling/number of knots may change. Generate key times from phase breakpoints **including shifted stance/swing transitions**, exact 0/D, sparse regular phase samples (e.g. 16–24 initially) and midpoint/extrema. Sorted unique times, endpoint value from phase 0, no float-duplicate boundary. Position interpolation is native workbench linear between authored samples; the dense-enough authored path approximates continuous math. Add keys only where shape/timing requires, independent of production fps. Check intermediate actual sample behavior.

```ts
type Vec = [number,number,number];
const phase = (p: number) => ((p%1)+1)%1;
const smooth = (u: number) => u*u*(3-2*u);
const step = (phaseValue: number, duty: number, a: number, lift: number): [number,number] => {
  const f = phase(phaseValue);
  if (f < duty) return [0,a-2*a*f/duty]; // [deltaY, deltaZ]
  const u=(f-duty)/(1-duty);
  // Cubic Hermite: same backwards velocity at stance/swing boundaries;
  // slight overshoot as foot changes direction is intentional.
  const h00=2*u**3-3*u*u+1, h10=u**3-2*u*u+u;
  const h01=-2*u**3+3*u*u, h11=u**3-u*u;
  const tangent=-2*a*(1-duty)/duty;
  return [lift*Math.sin(Math.PI*u)**2,
    -a*h00+tangent*h10+a*h01+tangent*h11];
};
const footTarget = (p:number, offset:number, center:Vec, duty:number,a:number,lift:number):Vec => {
  const [dy,dz]=step(p+offset,duty,a,lift);
  return [center[0],center[1]+dy,center[2]+dz];
};
// Use sampled [t, footTarget(t/D,...)] keys with reach(chain,"asset",keys).
// phaseKeys includes transitioned event times sec and exact end; terminal value = first.
```

Independent validation: use authored link lengths, target positions, knee/pole direction, analytic centerline and foot-ground geometry; do not simply assert step() against itself. Sampled analytic envelopes of pelvis-only motion, from 2,000 phases in planning (rounded m):

| Chain | Total link length | Max hip/shoulder-target distance | Margin |
|---|---:|---:|---:|
| Humanoid leg | .7963 | .7749 | .0214 |
| Dog foreleg | .5361 | .5186 | .0175 |
| Dog hindleg | .5972 | .4947 | .1025 |

These are reach bounds, not evidence that native solves/stylized posture are correct, especially three-link hind anatomy. Additional shoulder/torso rotation may consume margin. Analytic stride endpoints and lift: humanoid [(0,.20), (0,-.20),(.10,0),(0,.20)] relative at phase 0, .62, .81, 1; dog fore [(0,.13),(0,-.13),(.06,0),(0,.13)] at 0,.65,.825,1; dog hind same with .07 lift. Test actual native target convergence, signed bend, invariant link lengths, world sole/contact at reference stance samples and seam behavior. Do not assert exact slope continuity on discretely linearly interpolated tracks; assess differences at chosen interior and boundary-adjacent samples.

## 5. Other humanoid clips

**Reach:** 1.20 s nonloop, right arm; untouched legs/pelvis rest. Right wrist target absolute m with eased interpolation between explicit points: t=0 [-.22,.88,.02]; .20 [-.24,.98,.12]; .60 [-.25,1.14,.42]; .85 same; 1.20 same (hold endpoint). Shoulder approx [-.20,1.42,0]; max straight-line required distance at initial rest ~.541 m and final ~.507 vs total .547 m (small initial margin; test exact poses, avoid unnecessary chest-yaw while target is at rest). Head turn toward right hand yaw -8° from .20–.60 and neutral pitch/optional 4° tilt; chest turns subtly only once hand comes up, test actual reachable targets. Left arm neutral; wrist/end orientation via authored hand rotation for plausible downward/forward grip, no finger animation. Events optional contact at .60. Eased segments generate intermediate keys using smoothstep and linear target blends.

**Breathing:** D=3.0 s loop. Root and pelvis stationary. At phase 0, .25, .5, .75, 1 use normalized inhale b=(1-cos(2πp))/2 for chest pitch -1.0°*b, lower_spine pitch -.6°*b, small clavicle rotations ±1° about Z (or tiny shoulder offsets if desired), neck +.8°*b to neutralize head drift. Use a neutral standing pose with stable feet, no IK required if geometry at rest. No scale tracks or skin simulation. Subtle ~cm excursions, not full torso rocking. Sample seam, root invariance, chest excursion nonzero, no limb motion that distracts from idle.

## 6. Mechanical references — dimensions, pivots, motion

**Cupboard**, local front +Z, width 80 cm, depth 45 cm, height 90 cm. Root origin at floor center. Use integer-cm fixed body x[-40,40], y[0,90], z[-23,23], i.e. **46 cm** depth rather than approximate 45 cm; native pivot z=22.5 cm permitted (rig coordinates arbitrary metric), leaf with closed rest front. Body plates 3 cm, e.g. outer sides, back, shelf at 43 cm, top/base; usable interior. Door leaf x[-36,36], y[4,86], z[23,26] with hinge axis at (-36,0,22.5), joint `hinge` parent root, handle centered (30,80,~25.5) extending +Z. Leaf details: teal or warm painted wood #9A7150 / #B68D65, visible little asymmetrical wear or localized stripe, contrasting metal handle; non-moving body subtle grain. Bind leaf subtree including handle and localized mark entirely to hinge. Leaf interval x[-36,36] exact 72 cm, pivot x=-36; keep hinge gap to fixed side at closed and ensure actual opening clearance. Body and door separate logical render partitions if useful; do not confuse partitions with binding.
- Anchor `handle` hinge-local relative to pivot (66,80,3) cm; `wrist_contact` (66,80,7.5) cm to put wrist slightly toward the user when gripping, not same as handle center. Distinguish exact rig anchor coordinates from physical handle silhouette; adjust grip pose and handle mount accordingly.
- `open90`: duration .9 s nonloop, y rotation -90°*smooth(t/.9), 0 and end exact; negative Y rotates a +X distal point toward +Z (outward). Additional 0.225/0.45/0.675 s keys or a few more to express ease. `close90`: -90°→0, same ease. `open35`: .8 s, 0→-35° for coordinated interaction; actual partial opening prevents sweeping through actor. Include open/closed poses. Hinge fixed and wrist anchor traverses the circle of radius hypot(.66,.075)=.66425 m around vertical axis; at -90° hinge-local vector (.66,.075) in XZ becomes (-.075,.66); y remains .80. Test relative positions and fixed body at both ends and mid.
- `slide` asset: fixed frame width 180 cm (two 90 cm bays), height 210 cm, depth ~12 cm, open bay x[-90,0], right pocket x[0,90]. Moving leaf closed x[-88,-2], y[4,206], front track z[0,4], stationary rails along X, motion joint at (-45,0,2) cm, root plus slide_joint. Translate +.88 m on X into right bay, duration .9 s, smooth ease at endpoints; close mirror reversed times. Leaf stays at constant orientation/Y/Z. Use fixed surrounding frame and physical handle, no hinge. Distinct leaf detail moves with surface. Actual rail clearance remains asset-design concern; fixed pocket may be offset in depth to avoid solid overlap; do not fake open via visibility removal.

## 7. Coordinated cupboard interaction

Distinct physical assets in scene, user-facing side +Z of cabinet. Place cupboard origin at (0,0,.72) m in scene with Y rotation 180°, so cabinet faces actor at lower Z. Actor origin (-.46,0,.16) m facing +Z, left shoulder near (-.26,1.42,.16); chooses **left arm** for this particular interaction so torso stays to left of outward-swinging leaf. Standalone reach clip still right arm. This deliberate placement/crouch replaces vague earlier cupboard suggestion; not a new game constraint. Use left hand `wrist_contact` target separate from handle pivot. A1 positional IK only. Hinge world point (.36,0,.495); wrist closed (-.30,.80,.42), after 35° approximately (-.1376,.80,.0550). Actor-local targets subtract actor origin, in meters: closed (.16,.80,.26); open (.3224,.80,-.1050). Shoulder drops from y1.42 to y1.22 with pelvis -0.20 m; estimated max wrist distance along the arc ~.496 m (arm links ~.548); actual native targets and torso/door sweep need numeric and later qualitative check. Body off to left of leaf sweep with approximate clearance; reference geometry may require slight placement adjustment. This is a crouched low-cupboard reach, not an adult reaching straight down with fixed height.

Scene D=2.40 s, nonloop. Cabinet plays `open35` starting at .75 s (holds final -35). Actor use separate interaction clip:
| Time s | Pelvis Y offset m | Left wrist asset target m | Action |
|---:|---:|---|---|
| 0 | 0 | [.22,.88,.02] | standing |
| .25 | -.09 | [.22,.79,.02] | start crouch |
| .45 | -.20 | [.22,.70,.08] | low stance |
| .75 | -.20 | [.16,.80,.26] | wrist reaches closed-door contact |
| 1.15 | -.20 | [computed arc midpoint at 17.5°, asset-local] | follow active; baseline only |
| 1.55 | -.20 | [.3224,.80,-.1050] | reached partially open |
| 1.75 | -.20 | [.23,.71,.04] | withdraw |
| 2.40 | 0 | [.22,.88,.02] | return standing |

Use smoothstep sampled interpolation of pelvis and target keys; actual moving target overrides baseline via follow during [.75,1.55], actor left_arm to cabinet wrist_contact. At exact start/end use measured analytic arc endpoints (not rounded repeated discontinuity). Plant left and/or right leg over [0,2.4] after assigning their ankle target tracks at rest centers (+/- .10,.09,0), keeping feet composition-space while pelvis moves; compute foot FK pitch for crouch stance, use labeled soles. Author free left-hand FK rotation/grip orientation with numeric joint axes/geometry checks, not new orientation constraint. Right arm naturally balances, head looks at handle, keep shoulder rotation modest so reach margin remains. Follow target matches wrist origin, grip anchor may differ by authored orientation/offset; review real grip visually, verify wrist residual numerically. Verify hand off target at .45 and 1.75 (not artificially always following), hinge fixed, handle circle, contact inside, feet remain fixed within native tolerances. This clip can be amended with small shifts after first preview if collision/weight distribution is visibly wrong. Do not require locked high-level IK constraint to solve all collision/foot orientation.

## 8. Production seed and economical verification

Use source-owned reference profile with `pixelsPerUnit: 80` (illustrative, separate from geometry), `fps: 16` or `20`, orthographic elevation ~30–45°, canonical views side and game-relevant oblique + front as appropriate, world lighting with ambient plus subtle directional if existing profile supports it, depthRange a common range e.g. [-4,4] m and channels ["color","depth"]. Review APNG per clip side/oblique for walks, informative facing for reach/breath and door/interaction; do not produce all eight directions as review-only artifacts. Separate normal production package uses selected actual profile; no per-frame camera changes or crop refit beyond registered offsets. Retain tiny numeric source/host fixture first, full reference artifacts only after checks, and publish compact APNG/contact sheet reviewer-accessible artifacts as A1. No repetitive visual reads by implementer. 
- Pure: reconstruct selected joint absolute positions independently, verify parent/side, local anchors, link-length values, exact track endpoints/loop phase offsets, hinge and slide transforms. Use known motion seed values and actual evaluated transforms, source/helper and renderer checks described in M0017. 
- Native: sample a handful of key transition/interior times per clip (not every image), verify target residual, actual rest lengths, knee/elbow/hock bend direction, relative foot positions + world-equivalent motion, plausible sole height, signed mechanical displacement, held contact, no root drift, repeated random-access determinism. Use composition sample times .45,.75,1.15,1.55,1.75 for discriminating follow. Check stance at actual seam and swing midpoint. Record actual numerical margins/warnings; no false claims on one analytic envelope.
- Preview: independent programmatic small-image decode and comparison; actual final APNG previews and a few representative contact sheets are for planner/owner review of convincing movement, not an implementer test. If numeric evidence exposes a real design flaw, revise local source and rerun affected checks; the planner can make focused visual corrections after handoff. No new universal rig compatibility policy, arbitrary aesthetics thresholds or extra mandatory verification ceremony.
