// Rig contracts, concrete rigs, appearances (with variants) and assets.

import type { Ctx } from "./context";
import type { DiagnosticExtras, Span } from "./diagnostics";
import { geometryFormOf } from "./geometry";
import {
  add,
  eulerMatrix,
  isIdentity,
  length,
  type Mat3,
  matQuat,
  mulMat,
  mulVec,
  type Vec3,
  ZERO,
} from "./math";
import type {
  Box,
  ContractAnchor,
  ContractBone,
  ContractChain,
  ResolvedAppearance,
  ResolvedAsset,
  ResolvedContract,
  ResolvedLayer,
  ResolvedPart,
  ResolvedPartition,
  ResolvedRig,
  ResolvedSublayer,
  RigAnchor,
  RigBone,
  RigChain,
} from "./model";
import type { LayerNode, PartNode, TransformNode, Vec3Lit } from "./syntax";
import { type Found, suggest } from "./workspace";

const vec = (v: Vec3Lit): Vec3 => [v[0].value, v[1].value, v[2].value];

// ---- contracts -----------------------------------------------------------------------------

export function resolveContract(
  ctx: Ctx,
  found: Found<"rig_contract">,
): ResolvedContract | undefined {
  return ctx.cached(found.id, () => {
    const node = found.node;
    const decl = { declaration: found.id };
    let ok = true;
    const fail = (
      code: string,
      message: string,
      span: Span,
      extras: DiagnosticExtras = {},
    ): void => {
      ctx.error(code, message, span, { ...decl, ...extras });
      ok = false;
    };

    const bones = new Map<
      string,
      { parent: string | null; span: Span; parentSpan: Span | null }
    >();
    const anchors = new Map<string, ContractAnchor>();
    const chains: ContractChain[] = [];
    const chainNames = new Set<string>();
    for (const it of node.items) {
      if (it.kind !== "bone") continue;
      if (bones.has(it.name.name)) {
        fail(
          "rig.duplicate-bone",
          `bone '${it.name.name}' is declared twice`,
          it.name.span,
          { member: it.name.name },
        );
        continue;
      }
      bones.set(it.name.name, {
        parent: it.parent?.name ?? null,
        span: it.name.span,
        parentSpan: it.parent?.span ?? null,
      });
    }
    const roots = [...bones.entries()].filter(([, b]) => b.parent === null);
    if (roots.length === 0)
      fail(
        "rig.no-root",
        "a rig contract needs exactly one root bone ('parent none')",
        node.name.span,
      );
    for (const [n, b] of roots.slice(1)) {
      fail(
        "rig.multiple-roots",
        `bone '${n}' is a second root; a contract has exactly one root (parent none)`,
        b.span,
        {
          related: [
            {
              message: `first root '${roots[0]?.[0]}'`,
              span: roots[0]?.[1].span ?? null,
            },
          ],
        },
      );
    }
    for (const [n, b] of bones) {
      if (b.parent !== null && !bones.has(b.parent)) {
        fail(
          "rig.unknown-parent",
          `bone '${n}' has unknown parent '${b.parent}'${suggest(b.parent, bones.keys())}`,
          b.parentSpan ?? b.span,
          { member: n },
        );
      }
    }
    // parent cycles (connectedness follows from a single root plus acyclicity)
    const cycleReported = new Set<string>();
    for (const n of bones.keys()) {
      const seen: string[] = [];
      let cur: string | null = n;
      while (cur !== null && bones.has(cur)) {
        const at = seen.indexOf(cur);
        if (at >= 0) {
          const cyc = seen.slice(at);
          const key = [...cyc].sort().join(",");
          if (!cycleReported.has(key)) {
            cycleReported.add(key);
            fail(
              "rig.parent-cycle",
              `bone parents form a cycle: ${[...cyc, cyc[0]].join(" -> ")}`,
              bones.get(cyc[0] as string)?.span ?? node.name.span,
            );
          }
          break;
        }
        seen.push(cur);
        cur = bones.get(cur)?.parent ?? null;
      }
    }
    const pathUp = (from: string): string[] => {
      const path: string[] = [];
      let cur: string | null = from;
      const guard = new Set<string>();
      while (cur !== null && bones.has(cur) && !guard.has(cur)) {
        guard.add(cur);
        path.push(cur);
        cur = bones.get(cur)?.parent ?? null;
      }
      return path;
    };
    const rootName = roots[0]?.[0];
    for (const it of node.items) {
      if (it.kind === "anchor") {
        if (anchors.has(it.name.name)) {
          fail(
            "rig.duplicate-anchor",
            `anchor '${it.name.name}' is declared twice`,
            it.name.span,
            { member: it.name.name },
          );
          continue;
        }
        if (!bones.has(it.bone.name)) {
          fail(
            "rig.unknown-bone",
            `anchor '${it.name.name}' is on unknown bone '${it.bone.name}'${suggest(it.bone.name, bones.keys())}`,
            it.bone.span,
            { member: it.name.name },
          );
          continue;
        }
        if (
          it.name.name === "forward" &&
          rootName !== undefined &&
          it.bone.name !== rootName
        ) {
          fail(
            "rig.forward-anchor",
            `the 'forward' anchor must be on the root bone '${rootName}' (it expresses the asset's canonical forward frame)`,
            it.bone.span,
            { member: "forward" },
          );
        }
        anchors.set(it.name.name, { name: it.name.name, bone: it.bone.name });
      } else if (it.kind === "ik") {
        if (chainNames.has(it.name.name)) {
          fail(
            "rig.duplicate-chain",
            `IK chain '${it.name.name}' is declared twice`,
            it.name.span,
            { member: it.name.name },
          );
          continue;
        }
        chainNames.add(it.name.name);
        let good = true;
        for (const b of [it.root, it.end]) {
          if (!bones.has(b.name)) {
            fail(
              "rig.unknown-bone",
              `IK chain '${it.name.name}' names unknown bone '${b.name}'${suggest(b.name, bones.keys())}`,
              b.span,
              { member: it.name.name },
            );
            good = false;
          }
        }
        if (!good) continue;
        const up = pathUp(it.end.name);
        const ri = up.indexOf(it.root.name);
        if (it.root.name === it.end.name || ri <= 0) {
          fail(
            "rig.ik-chain",
            it.root.name === it.end.name
              ? `IK chain '${it.name.name}' root and end are the same bone; the root must be a strict ancestor of the end`
              : `IK chain '${it.name.name}': root '${it.root.name}' is not a strict ancestor of end '${it.end.name}'`,
            it.root.span,
            {
              member: it.name.name,
              expected: `'${it.root.name}' above '${it.end.name}' in the hierarchy`,
            },
          );
          continue;
        }
        chains.push({
          name: it.name.name,
          root: it.root.name,
          end: it.end.name,
          bones: up.slice(0, ri + 1).reverse(),
        });
      }
    }
    if (!ok || rootName === undefined) return undefined;
    const outBones: ContractBone[] = [...bones.entries()].map(([name, b]) => ({
      name,
      parent: b.parent,
    }));
    return {
      kind: "rig_contract",
      id: found.id,
      name: node.name.name,
      document: found.doc,
      span: node.name.span,
      root: rootName,
      bones: outBones,
      anchors: [...anchors.values()],
      chains,
    };
  });
}

// ---- concrete rigs -------------------------------------------------------------------------

interface Rest {
  position: Vec3;
  rotation: Vec3;
  span: Span;
}

function readTransforms(
  transforms: readonly TransformNode[],
  what: string,
  fail: (
    code: string,
    message: string,
    span: Span,
    extras?: DiagnosticExtras,
  ) => void,
  headerSpan: Span,
  member: string,
): Rest | undefined {
  const pos = transforms.filter((t) => t.kind === "position");
  const rot = transforms.filter((t) => t.kind === "rotation");
  if (pos.length > 1)
    fail(
      "rig.duplicate-transform",
      `${what} has more than one 'position'`,
      (pos[1] as TransformNode).span,
      { member },
    );
  if (rot.length > 1)
    fail(
      "rig.duplicate-transform",
      `${what} has more than one 'rotation'`,
      (rot[1] as TransformNode).span,
      { member },
    );
  const p = pos[0];
  if (!p) {
    fail("rig.missing-position", `${what} requires a 'position'`, headerSpan, {
      member,
    });
    return undefined;
  }
  if (pos.length > 1 || rot.length > 1) return undefined;
  return {
    position: vec(p.value),
    rotation: rot[0] ? vec(rot[0].value) : ZERO,
    span: headerSpan,
  };
}

export function resolveRig(
  ctx: Ctx,
  found: Found<"rig">,
): ResolvedRig | undefined {
  return ctx.cached(found.id, () => {
    const node = found.node;
    const decl = { declaration: found.id };
    let ok = true;
    const fail = (
      code: string,
      message: string,
      span: Span,
      extras: DiagnosticExtras = {},
    ): void => {
      ctx.error(code, message, span, { ...decl, ...extras });
      ok = false;
    };
    const cf = ctx.lookup(
      found.doc,
      node.contract,
      "rig_contract",
      "rig 'contract'",
      decl,
    );
    const contract = cf ? resolveContract(ctx, cf) : undefined;
    if (!contract) return undefined;

    const boneRest = new Map<string, Rest>();
    const anchorRest = new Map<string, Rest>();
    const poles = new Map<string, Vec3>();
    const seen = new Set<string>();
    const contractBones = new Set(contract.bones.map((b) => b.name));
    const contractAnchors = new Set(contract.anchors.map((a) => a.name));
    const contractChains = new Set(contract.chains.map((c) => c.name));
    for (const it of node.items) {
      const key = `${it.kind}:${it.name.name}`;
      const set =
        it.kind === "bone"
          ? contractBones
          : it.kind === "anchor"
            ? contractAnchors
            : contractChains;
      if (!set.has(it.name.name)) {
        fail(
          "rig.unknown-member",
          `rig '${node.name.name}' defines ${it.kind} '${it.name.name}' that contract '${contract.name}' does not declare${suggest(it.name.name, set)}`,
          it.name.span,
          { member: it.name.name },
        );
        continue;
      }
      if (seen.has(key)) {
        fail(
          "rig.duplicate-member",
          `${it.kind} '${it.name.name}' is defined twice in the rig`,
          it.name.span,
          { member: it.name.name },
        );
        continue;
      }
      seen.add(key);
      if (it.kind === "ik") {
        if (it.poles.length !== 1) {
          fail(
            "rig.pole",
            `IK chain '${it.name.name}' requires exactly one 'pole' (found ${it.poles.length})`,
            it.span,
            { member: it.name.name },
          );
          continue;
        }
        poles.set(it.name.name, vec((it.poles[0] as { value: Vec3Lit }).value));
      } else {
        const r = readTransforms(
          it.transforms,
          `${it.kind} '${it.name.name}'`,
          fail,
          it.name.span,
          it.name.name,
        );
        if (r)
          (it.kind === "bone" ? boneRest : anchorRest).set(it.name.name, r);
      }
    }
    for (const [label, names] of [
      ["bone", contractBones],
      ["anchor", contractAnchors],
      ["IK chain", contractChains],
    ] as const) {
      const missing = [...names].filter(
        (n) => !seen.has(`${label === "IK chain" ? "ik" : label}:${n}`),
      );
      if (missing.length > 0) {
        fail(
          "rig.missing-member",
          `rig '${node.name.name}' does not define ${label}${missing.length > 1 ? "s" : ""} required by contract '${contract.name}': ${missing.join(", ")}`,
          node.name.span,
          { expected: [...names].join(", ") },
        );
      }
    }
    if (!ok) return undefined;

    // rest world transforms
    const worldCache = new Map<string, { rot: Mat3; pos: Vec3 }>();
    const parentOf = new Map(contract.bones.map((b) => [b.name, b.parent]));
    const world = (b: string): { rot: Mat3; pos: Vec3 } => {
      const hit = worldCache.get(b);
      if (hit) return hit;
      const rest = boneRest.get(b) as Rest;
      const local = eulerMatrix(rest.rotation);
      const parent = parentOf.get(b);
      let w: { rot: Mat3; pos: Vec3 };
      if (parent === null || parent === undefined)
        w = { rot: local, pos: rest.position };
      else {
        const pw = world(parent);
        w = {
          rot: mulMat(pw.rot, local),
          pos: add(pw.pos, mulVec(pw.rot, rest.position)),
        };
      }
      worldCache.set(b, w);
      return w;
    };
    const bones: RigBone[] = contract.bones.map((b) => {
      const rest = boneRest.get(b.name) as Rest;
      const w = world(b.name);
      return {
        name: b.name,
        parent: b.parent,
        position: rest.position,
        rotation: rest.rotation,
        world: { position: w.pos, quaternion: matQuat(w.rot) },
      };
    });
    const anchors: RigAnchor[] = contract.anchors.map((a) => {
      const rest = anchorRest.get(a.name) as Rest;
      const bw = world(a.bone);
      const local = eulerMatrix(rest.rotation);
      const rot = mulMat(bw.rot, local);
      if (a.name === "forward" && !isIdentity(rot, 1e-6)) {
        fail(
          "rig.forward-orientation",
          "the 'forward' anchor must have identity orientation in the rest pose (its +Z toward asset +Z, its +Y toward asset +Y)",
          rest.span,
          { member: "forward", expected: "identity world rotation" },
        );
      }
      return {
        name: a.name,
        bone: a.bone,
        position: rest.position,
        rotation: rest.rotation,
        world: {
          position: add(bw.pos, mulVec(bw.rot, rest.position)),
          quaternion: matQuat(rot),
        },
      };
    });
    const chains: RigChain[] = contract.chains.map((c) => {
      const segmentLengths: number[] = [];
      for (let i = 1; i < c.bones.length; i++) {
        const b = c.bones[i] as string;
        const len = length((boneRest.get(b) as Rest).position);
        if (len === 0) {
          fail(
            "rig.zero-length-segment",
            `IK chain '${c.name}' has a zero-length segment: bone '${b}' sits at its parent joint (position 0 0 0), so the chain cannot bend`,
            (boneRest.get(b) as Rest).span,
            { member: c.name },
          );
        }
        segmentLengths.push(len);
      }
      return { ...c, segmentLengths, pole: poles.get(c.name) as Vec3 };
    });
    if (!ok) return undefined;
    return {
      kind: "rig",
      id: found.id,
      name: node.name.name,
      document: found.doc,
      span: node.name.span,
      contract: contract.id,
      bones,
      anchors,
      chains,
    };
  });
}

// ---- appearances ---------------------------------------------------------------------------

function clone<T>(x: T): T {
  if (Array.isArray(x)) return x.map(clone) as unknown as T;
  if (x !== null && typeof x === "object") {
    return Object.fromEntries(
      Object.entries(x).map(([k, v]) => [k, clone(v)]),
    ) as T;
  }
  return x;
}

export function partitionsOf(
  layers: readonly ResolvedLayer[],
): ResolvedPartition[] {
  const out: ResolvedPartition[] = [];
  for (const l of layers) {
    if (l.parts.length > 0) {
      out.push({
        id: `${l.name}/default`,
        layer: l.name,
        sublayer: null,
        priority: l.priority,
        parts: l.parts.map((p) => p.name),
      });
    }
    for (const s of l.sublayers) {
      out.push({
        id: `${l.name}/${s.name}`,
        layer: l.name,
        sublayer: s.name,
        priority: l.priority,
        parts: s.parts.map((p) => p.name),
      });
    }
  }
  return out;
}

export function resolveAppearance(
  ctx: Ctx,
  found: Found<"appearance">,
): ResolvedAppearance | undefined {
  return ctx.cached(found.id, () => {
    const node = found.node;
    const decl = { declaration: found.id };
    let ok = true;
    const fail = (
      code: string,
      message: string,
      span: Span,
      extras: DiagnosticExtras = {},
    ): void => {
      ctx.error(code, message, span, { ...decl, ...extras });
      ok = false;
    };
    const rigItems = node.items.filter((i) => i.kind === "rig");
    const baseItems = node.items.filter((i) => i.kind === "based_on");
    if (rigItems.length > 0 && baseItems.length > 0) {
      fail(
        "appearance.rig-and-base",
        "an appearance has either 'rig' (a base appearance) or 'based_on' (a variant that inherits the rig), not both",
        (baseItems[0] ?? node).span,
      );
    } else if (rigItems.length === 0 && baseItems.length === 0) {
      fail(
        "appearance.no-source",
        "an appearance needs a 'rig' (base) or 'based_on' (variant)",
        node.name.span,
      );
    }
    if (rigItems.length > 1)
      fail(
        "decl.duplicate-field",
        "an appearance has exactly one 'rig'",
        (rigItems[1] as { span: Span }).span,
      );
    if (baseItems.length > 1)
      fail(
        "decl.duplicate-field",
        "an appearance has exactly one 'based_on'",
        (baseItems[1] as { span: Span }).span,
      );

    let rigId: string | undefined;
    let contractId: string | undefined;
    let boneNames: Set<string> | undefined;
    let basedOn: string | null = null;
    let layers: ResolvedLayer[] = [];

    const rigRef = rigItems[0];
    const baseRef = baseItems[0];
    if (rigRef && rigRef.kind === "rig") {
      const rf = ctx.lookup(
        found.doc,
        rigRef.ref,
        "rig",
        "appearance 'rig'",
        decl,
      );
      const rig = rf ? resolveRig(ctx, rf) : undefined;
      if (rig) {
        rigId = rig.id;
        contractId = rig.contract;
        boneNames = new Set(rig.bones.map((b) => b.name));
      } else ok = false;
    } else if (baseRef && baseRef.kind === "based_on") {
      const bf = ctx.lookup(
        found.doc,
        baseRef.ref,
        "appearance",
        "'based_on'",
        decl,
      );
      if (bf) {
        const cyc = ctx.cycleThrough(bf.id);
        if (cyc) {
          fail(
            "ref.cycle",
            `appearance based_on cycle: ${cyc.join(" -> ")}`,
            baseRef.ref.span,
          );
        } else {
          const base = resolveAppearance(ctx, bf);
          if (base) {
            basedOn = base.id;
            rigId = base.rig;
            contractId = base.contract;
            layers = clone(base.layers) as ResolvedLayer[];
            const rf = ctx.cached(base.rig, () => undefined) as
              | ResolvedRig
              | undefined;
            boneNames = new Set(rf?.bones.map((b) => b.name) ?? []);
            if (!rf) boneNames = undefined;
          } else ok = false;
        }
      } else ok = false;
    }

    const resolvePart = (
      p: PartNode,
      scope: Set<string>,
      scopeLabel: string,
    ): ResolvedPart | undefined => {
      let good = true;
      if (scope.has(p.name.name)) {
        fail(
          "appearance.duplicate-part",
          `part '${p.name.name}' is declared twice in ${scopeLabel}`,
          p.name.span,
          { member: p.name.name },
        );
        good = false;
      }
      scope.add(p.name.name);
      const gf = ctx.lookup(
        found.doc,
        p.geometry,
        "geometry",
        `part '${p.name.name}' geometry`,
        { ...decl, member: p.name.name },
      );
      let geometryId: string | undefined;
      if (gf) {
        if (geometryFormOf(gf.node) === "template") {
          fail(
            "appearance.geometry-template",
            `part '${p.name.name}' references template '${gf.node.name.name}'; attach concrete geometry (instantiate the template with 'use')`,
            p.geometry.span,
            {
              member: p.name.name,
              expected: "concrete geometry",
              actual: "template",
            },
          );
          good = false;
        } else {
          geometryId = gf.id;
          ctx.geometries.set(gf.id, gf);
        }
      } else good = false;
      if (boneNames && !boneNames.has(p.attach.name)) {
        fail(
          "appearance.unknown-bone",
          `part '${p.name.name}' attaches to unknown bone '${p.attach.name}'${suggest(p.attach.name, boneNames)}`,
          p.attach.span,
          { member: p.name.name, expected: [...boneNames].join(", ") },
        );
        good = false;
      }
      const pos = p.transforms.filter((t) => t.kind === "position");
      const rot = p.transforms.filter((t) => t.kind === "rotation");
      if (pos.length > 1 || rot.length > 1) {
        fail(
          "appearance.duplicate-transform",
          `part '${p.name.name}' has a repeated position or rotation`,
          (pos[1] ?? rot[1] ?? p).span,
          { member: p.name.name },
        );
        good = false;
      }
      if (!good || !geometryId) return undefined;
      return {
        name: p.name.name,
        geometry: geometryId,
        attach: p.attach.name,
        position: pos[0] ? vec(pos[0].value) : ZERO,
        rotation: rot[0] ? vec(rot[0].value) : ZERO,
        span: p.span,
      };
    };

    const resolveLayer = (l: LayerNode): ResolvedLayer | undefined => {
      let good = true;
      if (!l.priority) {
        fail(
          "appearance.missing-priority",
          `layer '${l.name.name}' requires 'priority'`,
          l.name.span,
          { member: l.name.name },
        );
        good = false;
      }
      if (l.parts.length === 0 && l.sublayers.length === 0) {
        fail(
          "appearance.empty-layer",
          `layer '${l.name.name}' needs at least one part or sublayer`,
          l.name.span,
          { member: l.name.name },
        );
        good = false;
      }
      const scope = new Set<string>();
      const parts: ResolvedPart[] = [];
      for (const p of l.parts) {
        const rp = resolvePart(p, scope, `layer '${l.name.name}'`);
        if (rp) parts.push(rp);
        else good = false;
      }
      const subSeen = new Map<string, Span>();
      const sublayers: ResolvedSublayer[] = [];
      for (const s of l.sublayers) {
        if (subSeen.has(s.name.name)) {
          fail(
            "appearance.duplicate-sublayer",
            `sublayer '${s.name.name}' is declared twice in layer '${l.name.name}'`,
            s.name.span,
            { member: s.name.name },
          );
          good = false;
          continue;
        }
        subSeen.set(s.name.name, s.name.span);
        const sscope = new Set<string>();
        const sparts: ResolvedPart[] = [];
        for (const p of s.parts) {
          const rp = resolvePart(p, sscope, `sublayer '${s.name.name}'`);
          if (rp) sparts.push(rp);
          else good = false;
        }
        sublayers.push({ name: s.name.name, parts: sparts, span: s.span });
      }
      if (!good || !l.priority) return undefined;
      return {
        name: l.name.name,
        priority: l.priority.value,
        parts,
        sublayers,
        declaredIn: found.id,
        span: l.name.span,
      };
    };

    // Without a usable rig/base the layer operations would only produce cascading errors.
    if (!ok || !rigId || !contractId) return undefined;

    for (const it of node.items) {
      if (it.kind === "layer") {
        const rl = resolveLayer(it.layer);
        if (layers.some((x) => x.name === it.layer.name.name)) {
          fail(
            "appearance.duplicate-layer",
            `layer '${it.layer.name.name}' already exists in this appearance; use 'replace layer' to change it`,
            it.layer.name.span,
            { member: it.layer.name.name },
          );
        } else if (rl) layers.push(rl);
      } else if (it.kind === "replace_layer") {
        const rl = resolveLayer(it.layer);
        const at = layers.findIndex((x) => x.name === it.layer.name.name);
        if (at < 0) {
          fail(
            "appearance.layer-missing",
            `cannot replace layer '${it.layer.name.name}': no such layer exists at this point${suggest(
              it.layer.name.name,
              layers.map((l) => l.name),
            )}`,
            it.layer.name.span,
            {
              member: it.layer.name.name,
              expected: layers.map((l) => l.name).join(", "),
            },
          );
        } else if (rl) layers[at] = rl;
      } else if (it.kind === "remove_layer") {
        const at = layers.findIndex((x) => x.name === it.name.name);
        if (at < 0) {
          fail(
            "appearance.layer-missing",
            `cannot remove layer '${it.name.name}': no such layer exists at this point${suggest(
              it.name.name,
              layers.map((l) => l.name),
            )}`,
            it.name.span,
            {
              member: it.name.name,
              expected: layers.map((l) => l.name).join(", "),
            },
          );
        } else layers.splice(at, 1);
      }
    }
    if (!ok || !rigId || !contractId) return undefined;
    return {
      kind: "appearance",
      id: found.id,
      name: node.name.name,
      document: found.doc,
      span: node.name.span,
      rig: rigId,
      contract: contractId,
      basedOn,
      layers,
      partitions: partitionsOf(layers),
    };
  });
}

// ---- assets --------------------------------------------------------------------------------

export function resolveAsset(
  ctx: Ctx,
  found: Found<"asset">,
): ResolvedAsset | undefined {
  return ctx.cached(found.id, () => {
    const node = found.node;
    const decl = { declaration: found.id };
    let ok = true;
    const fail = (
      code: string,
      message: string,
      span: Span,
      extras: DiagnosticExtras = {},
    ): void => {
      ctx.error(code, message, span, { ...decl, ...extras });
      ok = false;
    };
    const af = ctx.lookup(
      found.doc,
      node.appearance,
      "appearance",
      "asset 'appearance'",
      decl,
    );
    const appearance = af ? resolveAppearance(ctx, af) : undefined;
    if (!appearance) ok = false;
    let bounds: Box | null = null;
    let footprint: Box | null = null;
    for (const b of node.bounds) {
      const min = vec(b.from);
      const max = vec(b.to);
      const existing = b.kind === "bounds" ? bounds : footprint;
      if (existing) {
        fail(
          "decl.duplicate-field",
          `an asset has at most one '${b.kind}'`,
          b.span,
        );
        continue;
      }
      let good = true;
      for (let a = 0; a < 3; a++) {
        if ((min[a] as number) > (max[a] as number)) {
          fail(
            "asset.bounds-order",
            `${b.kind} 'from' must be the minimum corner: ${"xyz"[a]} ${min[a]} exceeds ${max[a]}`,
            b.span,
            { expected: "from <= to on every axis" },
          );
          good = false;
          break;
        }
      }
      if (b.kind === "footprint" && (min[1] !== 0 || max[1] !== 0)) {
        fail(
          "asset.footprint-y",
          "a footprint lies at Y = 0: both Y values must be 0",
          b.span,
          {
            expected: "y = 0 for both corners",
            actual: `${min[1]} and ${max[1]}`,
          },
        );
        good = false;
      }
      if (!good) continue;
      if (b.kind === "bounds") bounds = { min, max };
      else footprint = { min, max };
    }
    if (!ok || !appearance) return undefined;
    return {
      kind: "asset",
      id: found.id,
      name: node.name.name,
      document: found.doc,
      span: node.name.span,
      appearance: appearance.id,
      rig: appearance.rig,
      contract: appearance.contract,
      bounds,
      footprint,
    };
  });
}
