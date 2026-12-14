// biome-ignore-all lint/suspicious/noExplicitAny: page-side research code reads loosely typed host globals
// M0005 Step 1 research prototype (disposable): page-side driver bundled for the editor renderer.
//
// It reuses the PRODUCT's own compile / plan / native-build / repose / render code unchanged
// (imported, never patched) and adds only the candidate-B scheduling prototype around it:
// sample definitions (sampler.ts) -> synthetic resolved poses -> planRealization -> repose
// (native FK + displayIK) -> read evaluated native state. `window.M5` is the whole surface.

import type {
  ResolvedAnimation,
  ResolvedComposition,
  ResolvedModel,
  ResolvedPose,
} from "../../../src/dsl";
import { compile } from "../../../src/dsl";
import type { Vec3 } from "../../../src/dsl/math";
import {
  captureViewports,
  encodePng,
  FLAT_LIGHTING,
  gatherScene,
  renderView,
} from "../../../src/plugin/preview";
import {
  buildProject,
  HOST_SCALE,
  inProject,
  type Owned,
  repose,
} from "../../../src/plugin/realizer";
import { composeSheet, type SheetView } from "../../../src/preview/sheet";
import { matrixToEuler } from "../../../src/realize/frames";
import {
  planRealization,
  type RealizationPlan,
} from "../../../src/realize/plan";
import {
  type InstanceSample,
  type SampledTarget,
  sampleInstance,
  toPose,
} from "./sampler";

interface Session {
  readonly id: string;
  readonly owned: Owned;
  readonly model: ResolvedModel;
  readonly comp: ResolvedComposition;
  /** Initial placement, computed once at time zero and held (not a persistent joint). */
  readonly placements: Map<string, { position: Vec3; rotation: Vec3 }>;
  readonly plantCache: Map<string, Vec3>;
  counters: { plans: number; solves: number; planMs: number; hostMs: number };
}
const sessions = new Map<string, Session>();
let seq = 0;

const now = () => performance.now();
const S = HOST_SCALE;

function synthModel(
  model: ResolvedModel,
  comp: ResolvedComposition,
  poses: ReadonlyMap<string, ResolvedPose>,
  placements: ReadonlyMap<string, { position: Vec3; rotation: Vec3 }> | null,
): ResolvedModel {
  const instances = comp.instances.map((i) => {
    const pl = placements?.get(i.name);
    return {
      ...i,
      clip: null,
      pose: (poses.get(i.name) as ResolvedPose).id,
      ...(pl
        ? { position: pl.position, rotation: pl.rotation, align: null }
        : {}),
    };
  });
  const synthComp = {
    ...comp,
    instances,
    constraints: [],
  } as ResolvedComposition;
  const byId = new Map([...poses.values()].map((p) => [p.id, p]));
  return {
    ...model,
    get: (id: string) =>
      byId.get(id) ?? (id === comp.id ? synthComp : model.get(id)),
    find: (kind: string, id: string) =>
      kind === "pose" && byId.has(id)
        ? byId.get(id)
        : kind === "composition" && id === comp.id
          ? synthComp
          : (model.find as any)(kind, id),
    ofKind: (kind: string) =>
      kind === "composition"
        ? model
            .ofKind("composition")
            .map((c) => (c.id === comp.id ? synthComp : c))
        : (model.ofKind as any)(kind),
  } as unknown as ResolvedModel;
}

function samplesAt(
  model: ResolvedModel,
  comp: ResolvedComposition,
  t: number,
  ignoreClips = false,
): Map<string, InstanceSample> {
  const out = new Map<string, InstanceSample>();
  for (const i of comp.instances) {
    const ip = i.pose ? (model.find("pose", i.pose) ?? null) : null;
    let clip: Parameters<typeof sampleInstance>[1] = null;
    if (i.clip && !ignoreClips) {
      const anim = model.find(
        "animation",
        i.clip.animation,
      ) as ResolvedAnimation;
      clip = {
        anim,
        basePose: anim.basePose
          ? (model.find("pose", anim.basePose) ?? null)
          : null,
        start: i.clip.start,
      };
    }
    out.set(i.name, sampleInstance(ip, clip, t));
  }
  return out;
}

function posesFor(
  model: ResolvedModel,
  comp: ResolvedComposition,
  samples: ReadonlyMap<string, InstanceSample>,
  overrides: ReadonlyMap<string, ReadonlyMap<string, SampledTarget>>,
): Map<string, ResolvedPose> {
  const poses = new Map<string, ResolvedPose>();
  for (const i of comp.instances) {
    poses.set(
      i.name,
      toPose(
        `probe#${i.name}`,
        i.contract,
        samples.get(i.name) as InstanceSample,
        overrides.get(i.name) ?? new Map(),
      ),
    );
  }
  void model;
  return poses;
}

const worldAt = (
  mesh: any,
  local: [number, number, number] = [0, 0, 0],
): Vec3 => {
  const e = mesh.matrixWorld.elements as number[];
  const [x, y, z] = local;
  const g = (i: number) => e[i] as number;
  return [
    (g(0) * x + g(4) * y + g(8) * z + g(12)) / S,
    (g(1) * x + g(5) * y + g(9) * z + g(13)) / S,
    (g(2) * x + g(6) * y + g(10) * z + g(14)) / S,
  ];
};

/** Evaluated native state in composition space: anchor frames, bone pivots, chain ends. */
function readState(s: Session) {
  const out: Record<string, any> = {};
  for (const [name, nat] of s.owned.instances) {
    const anchors: Record<string, any> = {};
    for (const [a, loc] of nat.anchors) {
      const m = (loc as any).mesh;
      anchors[a] = frameOfMesh(m);
    }
    const bones: Record<string, any> = {};
    for (const [b, g] of nat.bones) bones[b] = frameOfMesh((g as any).mesh);
    out[name] = { anchors, bones };
  }
  return out;
}
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** World frame of a native object: origin and the images of its unit local axes (physical units). */
function frameOfMesh(m: any) {
  const o = worldAt(m);
  return {
    t: o,
    x: sub(worldAt(m, [S, 0, 0]), o),
    y: sub(worldAt(m, [0, S, 0]), o),
    z: sub(worldAt(m, [0, 0, S]), o),
  };
}

function applyNow(
  s: Session,
  t: number,
  overrides: ReadonlyMap<string, ReadonlyMap<string, SampledTarget>>,
  placements: Session["placements"] | null,
) {
  const t0 = now();
  const samples = samplesAt(s.model, s.comp, t);
  const poses = posesFor(s.model, s.comp, samples, overrides);
  const m = synthModel(s.model, s.comp, poses, placements);
  const planned = planRealization(
    m,
    { kind: "composition", id: s.comp.id },
    { staticInspection: true },
  );
  if (!planned.ok)
    throw new Error(planned.diagnostics.map((d) => d.message).join("; "));
  const t1 = now();
  const ik = inProject(s.owned.project, "probe evaluation", () =>
    repose(s.owned, planned.plan as RealizationPlan),
  );
  const t2 = now();
  s.counters.plans++;
  s.counters.solves++;
  s.counters.planMs += t1 - t0;
  s.counters.hostMs += t2 - t1;
  return { ik, samples };
}

function chainEnd(s: Session, instance: string, chain: string): Vec3 {
  const nat = s.owned.instances.get(instance) as any;
  const c = nat.plan.chains.find((x: any) => x.name === chain);
  return worldAt(nat.bones.get(c.end).mesh);
}
function anchorPos(s: Session, instance: string, anchor: string): Vec3 {
  const nat = s.owned.instances.get(instance) as any;
  return worldAt(nat.anchors.get(anchor).mesh);
}

/**
 * Candidate-B scheduler prototype for one instant. Always starts from rest/baseline (never from
 * the previously evaluated time): baseline pass, then plants (start-time baseline end position,
 * recomputed by evaluating the start instant), then follows in dependency order (the target's
 * evaluated anchor is read from the native scene after the target instance is evaluated).
 */
function evaluateAt(s: Session, t: number) {
  // Native meshes exist only for the selected project: select once, read everything, give the prior selection back.
  return inProject(s.owned.project, "probe evaluation", () =>
    evaluateSelected(s, t),
  );
}

function evaluateSelected(s: Session, t: number) {
  const wall0 = now();
  const c0 = { ...s.counters };
  const overrides = new Map<string, Map<string, SampledTarget>>();
  const set = (inst: string, chain: string, position: Vec3) => {
    const m = overrides.get(inst) ?? new Map<string, SampledTarget>();
    m.set(chain, { space: "composition", position });
    overrides.set(inst, m);
  };
  let res = applyNow(s, t, overrides, s.placements);
  const active = s.comp.constraints.filter((c) => c.start <= t && t <= c.end);
  const notes: string[] = [];
  for (const c of active) {
    if (c.kind === "plant") {
      const key = `${c.instance}.${c.chain}@${c.start}`;
      let held = s.plantCache.get(key);
      if (!held) {
        // Baseline at the interval start, before this plant applies (no overrides), then restore t.
        applyNow(s, c.start, new Map(), s.placements);
        held = chainEnd(s, c.instance, c.chain);
        s.plantCache.set(key, held);
        notes.push(`plant ${key} start-time baseline recomputed`);
      }
      set(c.instance, c.chain, held);
    }
  }
  // Follows: instance order by dependency (target instance before follower).
  const follows = active.filter((c) => c.kind === "follow") as any[];
  const done = new Set<string>();
  const order: any[] = [];
  const pending = follows.slice();
  while (pending.length) {
    const i = pending.findIndex(
      (f) => !pending.some((g) => g !== f && g.instance === f.targetInstance),
    );
    const f = pending.splice(Math.max(i, 0), 1)[0];
    order.push(f);
  }
  if (active.some((c) => c.kind === "plant") || order.length) {
    // Evaluate with plants applied first so follow targets read the settled target-instance state.
    res = applyNow(s, t, overrides, s.placements);
  }
  for (const f of order) {
    set(f.instance, f.chain, anchorPos(s, f.targetInstance, f.targetAnchor));
    res = applyNow(s, t, overrides, s.placements);
    done.add(`${f.instance}.${f.chain}`);
  }
  const state = readState(s);
  const ends: Record<string, Vec3> = {};
  for (const inst of s.comp.instances)
    for (const c of (s.owned.instances.get(inst.name) as any).plan.chains)
      ends[`${inst.name}.${c.name}`] = chainEnd(s, inst.name, c.name);
  return {
    t,
    state,
    ends,
    ik: res.ik.map((o) => ({
      key: `${o.instance}.${o.chain}`,
      status: o.status,
      error: o.error,
      reach: o.reach,
      distanceFromRoot: o.distanceFromRoot,
    })),
    active: active.map((c) =>
      c.kind === "follow"
        ? `follow ${c.instance}.${c.chain}->${c.targetInstance}.${c.targetAnchor}`
        : `plant ${c.instance}.${c.chain}`,
    ),
    notes,
    counters: {
      applies: s.counters.solves - c0.solves,
      planMs: s.counters.planMs - c0.planMs,
      hostMs: s.counters.hostMs - c0.hostMs,
    },
    wallMs: now() - wall0,
  };
}

async function open(
  snapshot: Record<string, string>,
  entries: string[],
  compName: string,
  rest = false,
) {
  const compiled = compile(snapshot, { entries });
  if (!compiled.ok)
    throw new Error(compiled.diagnostics.map((d) => d.message).join("; "));
  const model = compiled.model;
  const comp = model
    .ofKind("composition")
    .find((c) => c.name === compName) as ResolvedComposition;
  if (!comp) throw new Error(`no composition ${compName}`);
  const id = `probe-${++seq}`;
  // Time-zero baseline with the authored alignment retained: the product's own settle computes
  // the initial placement from the evaluated (post-IK) anchor frames once.
  const samples0 = samplesAt(model, comp, 0, rest);
  const poses0 = posesFor(model, comp, samples0, new Map());
  const m0 = synthModel(model, comp, poses0, null);
  const target = { kind: "composition" as const, id: comp.id };
  const planned = planRealization(m0, target, { staticInspection: true });
  if (!planned.ok)
    throw new Error(planned.diagnostics.map((d) => d.message).join("; "));
  const built = await buildProject(id, planned.plan, id, (evaluated) => {
    const again = planRealization(
      m0,
      target,
      { staticInspection: true },
      evaluated,
    );
    return again.ok ? again.plan : null;
  });
  const placements = new Map<string, { position: Vec3; rotation: Vec3 }>();
  for (const i of built.owned.plan.instances)
    placements.set(i.name, {
      position: i.placementFrame.t,
      rotation: i.aligned
        ? matrixToEuler(i.placementFrame.r)
        : i.placement.rotation,
    });
  const s: Session = {
    id,
    owned: built.owned,
    model,
    comp,
    placements,
    plantCache: new Map(),
    counters: { plans: 0, solves: 0, planMs: 0, hostMs: 0 },
  };
  sessions.set(id, s);
  return {
    id,
    projectUuid: built.owned.project.uuid,
    placements: Object.fromEntries([...placements].map(([k, v]) => [k, v])),
    duration: comp.duration,
    constraints: comp.constraints.map((c) => ({ ...c, span: undefined })),
    warnings: built.warnings,
  };
}

function session(id: string): Session {
  const s = sessions.get(id);
  if (!s) throw new Error(`unknown session ${id}`);
  return s;
}

function render(
  id: string,
  times: number[],
  azimuth: number,
  elevation: number,
  ppu: number,
  labelPrefix: string,
  atRest = false,
) {
  const s = session(id);
  const restore = captureViewports();
  const views: SheetView[] = [];
  const stats: {
    t: number;
    covered: number;
    evalMs: number;
    renderMs: number;
  }[] = [];
  try {
    for (const t of times) {
      const e0 = now();
      if (atRest) {
        // Native state exactly as the static (M0004) path would show it: rest/instance pose, t ignored.
        applyNow(s, -1e9, new Map(), s.placements);
      } else evaluateAt(s, t);
      const e1 = now();
      const v = inProject(s.owned.project, "probe render", () =>
        renderView(
          s.owned,
          gatherScene(s.owned),
          { azimuth, elevation },
          ppu,
          FLAT_LIGHTING,
          0,
        ),
      );
      stats.push({
        t,
        covered: v.covered,
        evalMs: e1 - e0,
        renderMs: now() - e1,
      });
      views.push({
        label: `${labelPrefix}${atRest ? "REST" : `T=${t.toFixed(2)}`}`,
        image: { width: v.width, height: v.height, data: v.rgba },
        offset: v.offset,
      });
    }
  } finally {
    restore();
  }
  const composed = composeSheet(views, { sheetScale: 2 });
  return {
    png: encodePng(composed.image),
    stats,
    width: composed.image.width,
    height: composed.image.height,
  };
}

async function close(id: string) {
  const s = session(id);
  sessions.delete(id);
  (s.owned.project as any).locked = false;
  s.owned.project.saved = true;
  await s.owned.project.close(true);
}

/** Per-bone local transforms of the evaluated native state (for deriving an inspection animation). */
function bake(id: string, times: number[]) {
  const s = session(id);
  const frames: any[] = [];
  inProject(s.owned.project, "probe bake", () => {
    for (const t of times) {
      evaluateSelected(s, t);
      const rec: Record<string, any> = {};
      for (const [iname, nat] of s.owned.instances)
        for (const [bone, g] of nat.bones) {
          const grp: any = g;
          const parent = grp.parent;
          const po = parent === "root" ? [0, 0, 0] : parent.origin;
          rec[`${iname}/${bone}`] = {
            rotation: [...grp.rotation],
            position: [
              grp.origin[0] - po[0],
              grp.origin[1] - po[1],
              grp.origin[2] - po[2],
            ],
          };
        }
      frames.push({ t, rec });
    }
  });
  return frames;
}

(globalThis as any).M5 = {
  bake,
  open,
  evaluate: (id: string, t: number) => evaluateAt(session(id), t),
  render,
  close,
  /** Native evaluated pose of one time without scheduling (baseline only), for FK comparisons. */
  baseline: (id: string, t: number) => {
    const s = session(id);
    return inProject(s.owned.project, "probe baseline", () => {
      const r = applyNow(s, t, new Map(), s.placements);
      return { ik: r.ik, state: readState(s) };
    });
  },
  counters: (id: string) => ({ ...session(id).counters }),
};
