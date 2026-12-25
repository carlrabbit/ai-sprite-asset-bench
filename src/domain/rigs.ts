// Rig contracts, concrete rigs, appearances and assets.

import { type Ctx, splitId, suggest } from "./context";
import type { InputOf, LayerInput, PartInput } from "./declarations";
import type { DiagnosticExtras } from "./diagnostics";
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

type Fail = (code: string, message: string, extras?: DiagnosticExtras) => void;

function reporter(ctx: Ctx, id: string): { fail: Fail; ok: () => boolean } {
  let ok = true;
  return {
    fail: (code, message, extras = {}) => {
      ctx.error(code, message, { declaration: id, ...extras });
      ok = false;
    },
    ok: () => ok,
  };
}

// ---- contracts -----------------------------------------------------------------------------

export function resolveContract(
  ctx: Ctx,
  node: InputOf<"rig_contract">,
): ResolvedContract | undefined {
  return ctx.cached(node.id, () => {
    const { document, name } = splitId(node.id);
    const { fail, ok } = reporter(ctx, node.id);

    const bones = new Map<string, string | null>();
    for (const b of node.bones) {
      if (bones.has(b.name))
        fail("rig.duplicate-bone", `bone '${b.name}' is declared twice`, {
          member: b.name,
        });
      else bones.set(b.name, b.parent ?? null);
    }
    const roots = [...bones.entries()].filter(([, p]) => p === null);
    if (roots.length === 0)
      fail("rig.no-root", "a rig contract needs exactly one root bone");
    for (const [n] of roots.slice(1))
      fail(
        "rig.multiple-roots",
        `bone '${n}' is a second root; a contract has exactly one root (first: '${roots[0]?.[0]}')`,
        { member: n },
      );
    for (const [n, parent] of bones)
      if (parent !== null && !bones.has(parent))
        fail(
          "rig.unknown-parent",
          `bone '${n}' has unknown parent '${parent}'${suggest(parent, bones.keys())}`,
          { member: n },
        );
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
              { member: cyc[0] as string },
            );
          }
          break;
        }
        seen.push(cur);
        cur = bones.get(cur) ?? null;
      }
    }
    const pathUp = (from: string): string[] => {
      const path: string[] = [];
      let cur: string | null = from;
      const guard = new Set<string>();
      while (cur !== null && bones.has(cur) && !guard.has(cur)) {
        guard.add(cur);
        path.push(cur);
        cur = bones.get(cur) ?? null;
      }
      return path;
    };
    const rootName = roots[0]?.[0];

    const anchors = new Map<string, ContractAnchor>();
    for (const a of node.anchors ?? []) {
      if (anchors.has(a.name)) {
        fail("rig.duplicate-anchor", `anchor '${a.name}' is declared twice`, {
          member: a.name,
        });
        continue;
      }
      if (!bones.has(a.bone)) {
        fail(
          "rig.unknown-bone",
          `anchor '${a.name}' is on unknown bone '${a.bone}'${suggest(a.bone, bones.keys())}`,
          { member: a.name },
        );
        continue;
      }
      if (a.name === "forward" && rootName !== undefined && a.bone !== rootName)
        fail(
          "rig.forward-anchor",
          `the 'forward' anchor must be on the root bone '${rootName}' (it expresses the asset's canonical forward frame)`,
          { member: "forward" },
        );
      anchors.set(a.name, { name: a.name, bone: a.bone });
    }

    const chains: ContractChain[] = [];
    const chainNames = new Set<string>();
    for (const c of node.chains ?? []) {
      if (chainNames.has(c.name)) {
        fail("rig.duplicate-chain", `IK chain '${c.name}' is declared twice`, {
          member: c.name,
        });
        continue;
      }
      chainNames.add(c.name);
      const unknown = [c.root, c.end].filter((b) => !bones.has(b));
      for (const b of unknown)
        fail(
          "rig.unknown-bone",
          `IK chain '${c.name}' names unknown bone '${b}'${suggest(b, bones.keys())}`,
          { member: c.name },
        );
      if (unknown.length > 0) continue;
      const up = pathUp(c.end);
      const ri = up.indexOf(c.root);
      if (c.root === c.end || ri <= 0) {
        fail(
          "rig.ik-chain",
          c.root === c.end
            ? `IK chain '${c.name}' root and end are the same bone; the root must be a strict ancestor of the end`
            : `IK chain '${c.name}': root '${c.root}' is not a strict ancestor of end '${c.end}'`,
          {
            member: c.name,
            expected: `'${c.root}' above '${c.end}' in the hierarchy`,
          },
        );
        continue;
      }
      chains.push({
        name: c.name,
        root: c.root,
        end: c.end,
        bones: up.slice(0, ri + 1).reverse(),
      });
    }
    if (!ok() || rootName === undefined) return undefined;
    const outBones: ContractBone[] = [...bones.entries()].map(
      ([boneName, parent]) => ({ name: boneName, parent }),
    );
    return {
      kind: "rig_contract",
      id: node.id,
      name,
      document,
      root: rootName,
      bones: outBones,
      anchors: [...anchors.values()],
      chains,
    };
  });
}

// ---- concrete rigs -------------------------------------------------------------------------

interface Rest {
  readonly position: Vec3;
  readonly rotation: Vec3;
}

export function resolveRig(
  ctx: Ctx,
  node: InputOf<"rig">,
): ResolvedRig | undefined {
  return ctx.cached(node.id, () => {
    const { document, name } = splitId(node.id);
    const { fail, ok } = reporter(ctx, node.id);
    const cf = ctx.lookup(node.contract, "rig_contract", "rig 'contract'", {
      declaration: node.id,
    });
    const contract = cf ? resolveContract(ctx, cf) : undefined;
    if (!contract) return undefined;

    /** Collects one value per contract member, reporting unknown, duplicate and missing members. */
    const members = <T extends { name: string }>(
      label: "bone" | "anchor" | "IK chain",
      given: readonly T[],
      required: readonly string[],
    ): Map<string, T> => {
      const known = new Set(required);
      const out = new Map<string, T>();
      for (const it of given) {
        if (!known.has(it.name))
          fail(
            "rig.unknown-member",
            `rig '${name}' defines ${label} '${it.name}' that contract '${contract.name}' does not declare${suggest(it.name, known)}`,
            { member: it.name },
          );
        else if (out.has(it.name))
          fail(
            "rig.duplicate-member",
            `${label} '${it.name}' is defined twice in the rig`,
            { member: it.name },
          );
        else out.set(it.name, it);
      }
      const missing = required.filter((n) => !out.has(n));
      if (missing.length > 0)
        fail(
          "rig.missing-member",
          `rig '${name}' does not define ${label}${missing.length > 1 ? "s" : ""} required by contract '${contract.name}': ${missing.join(", ")}`,
          { expected: required.join(", ") },
        );
      return out;
    };
    const rests = (
      given: Map<
        string,
        { position: Vec3; rotation?: Vec3 | undefined; name: string }
      >,
    ): Map<string, Rest> =>
      new Map(
        [...given].map(([n, r]) => [
          n,
          { position: r.position, rotation: r.rotation ?? ZERO },
        ]),
      );
    const boneRest = rests(
      members(
        "bone",
        node.bones,
        contract.bones.map((b) => b.name),
      ),
    );
    const anchorRest = rests(
      members(
        "anchor",
        node.anchors ?? [],
        contract.anchors.map((a) => a.name),
      ),
    );
    const poles = new Map(
      [
        ...members(
          "IK chain",
          node.chains ?? [],
          contract.chains.map((c) => c.name),
        ),
      ].map(([n, c]) => [n, c.pole]),
    );
    if (!ok()) return undefined;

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
      if (a.name === "forward" && !isIdentity(rot, 1e-6))
        fail(
          "rig.forward-orientation",
          "the 'forward' anchor must have identity orientation in the rest pose (its +Z toward asset +Z, its +Y toward asset +Y)",
          { member: "forward", expected: "identity world rotation" },
        );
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
        if (len === 0)
          fail(
            "rig.zero-length-segment",
            `IK chain '${c.name}' has a zero-length segment: bone '${b}' sits at its parent joint (position 0 0 0), so the chain cannot bend`,
            { member: c.name },
          );
        segmentLengths.push(len);
      }
      return { ...c, segmentLengths, pole: poles.get(c.name) as Vec3 };
    });
    if (!ok()) return undefined;
    return {
      kind: "rig",
      id: node.id,
      name,
      document,
      contract: contract.id,
      bones,
      anchors,
      chains,
    };
  });
}

// ---- appearances ---------------------------------------------------------------------------

export function partitionsOf(
  layers: readonly ResolvedLayer[],
): ResolvedPartition[] {
  const out: ResolvedPartition[] = [];
  for (const l of layers) {
    if (l.parts.length > 0) {
      out.push({
        id: l.name,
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
  node: InputOf<"appearance">,
): ResolvedAppearance | undefined {
  return ctx.cached(node.id, () => {
    const { document, name } = splitId(node.id);
    const { fail, ok } = reporter(ctx, node.id);
    const rf = ctx.lookup(node.rig, "rig", "appearance 'rig'", {
      declaration: node.id,
    });
    const rig = rf ? resolveRig(ctx, rf) : undefined;
    if (!rig) return undefined;
    const boneNames = new Set(rig.bones.map((b) => b.name));

    let partsOk = true;
    const resolveParts = (
      given: readonly PartInput[],
      scopeLabel: string,
    ): ResolvedPart[] => {
      const scope = new Set<string>();
      const out: ResolvedPart[] = [];
      for (const p of given) {
        let good = true;
        if (scope.has(p.name)) {
          fail(
            "appearance.duplicate-part",
            `part '${p.name}' is declared twice in ${scopeLabel}`,
            { member: p.name },
          );
          good = false;
        }
        scope.add(p.name);
        const geometry = ctx.lookup(
          p.geometry,
          "geometry",
          `part '${p.name}' geometry`,
          { declaration: node.id, member: p.name },
        );
        if (!boneNames.has(p.attach)) {
          fail(
            "appearance.unknown-bone",
            `part '${p.name}' attaches to unknown bone '${p.attach}'${suggest(p.attach, boneNames)}`,
            { member: p.name, expected: [...boneNames].join(", ") },
          );
          good = false;
        }
        if (good && geometry)
          out.push({
            name: p.name,
            geometry: geometry.id,
            attach: p.attach,
            position: p.position ?? ZERO,
            rotation: p.rotation ?? ZERO,
            component: p.component ?? p.name,
          });
        else partsOk = false;
      }
      return out;
    };

    const resolveLayer = (l: LayerInput): ResolvedLayer => {
      if (!l.parts?.length && !l.sublayers?.length)
        fail(
          "appearance.empty-layer",
          `layer '${l.name}' needs at least one part or sublayer`,
          { member: l.name },
        );
      const parts = resolveParts(l.parts ?? [], `layer '${l.name}'`);
      const seen = new Set<string>();
      const sublayers: ResolvedSublayer[] = [];
      for (const s of l.sublayers ?? []) {
        if (seen.has(s.name)) {
          fail(
            "appearance.duplicate-sublayer",
            `sublayer '${s.name}' is declared twice in layer '${l.name}'`,
            { member: s.name },
          );
          continue;
        }
        seen.add(s.name);
        sublayers.push({
          name: s.name,
          parts: resolveParts(s.parts, `sublayer '${s.name}'`),
        });
      }
      return { name: l.name, priority: l.priority, parts, sublayers };
    };

    const layers: ResolvedLayer[] = [];
    for (const l of node.layers) {
      if (layers.some((x) => x.name === l.name))
        fail(
          "appearance.duplicate-layer",
          `layer '${l.name}' is declared twice`,
          { member: l.name },
        );
      else layers.push(resolveLayer(l));
    }
    if (!ok() || !partsOk) return undefined;
    return {
      kind: "appearance",
      id: node.id,
      name,
      document,
      rig: rig.id,
      contract: rig.contract,
      layers,
      partitions: partitionsOf(layers),
    };
  });
}

// ---- assets --------------------------------------------------------------------------------

export function resolveAsset(
  ctx: Ctx,
  node: InputOf<"asset">,
): ResolvedAsset | undefined {
  return ctx.cached(node.id, () => {
    const { document, name } = splitId(node.id);
    const { fail, ok } = reporter(ctx, node.id);
    const af = ctx.lookup(node.appearance, "appearance", "asset 'appearance'", {
      declaration: node.id,
    });
    const appearance = af ? resolveAppearance(ctx, af) : undefined;
    const check = (
      kind: "bounds" | "footprint",
      b: { min: Vec3; max: Vec3 } | undefined,
    ): Box | null => {
      if (!b) return null;
      const { min, max } = b;
      for (let a = 0; a < 3; a++)
        if ((min[a] as number) > (max[a] as number)) {
          fail(
            "asset.bounds-order",
            `${kind} 'min' must be the minimum corner: ${"xyz"[a]} ${min[a]} exceeds ${max[a]}`,
            { expected: "min <= max on every axis" },
          );
          return null;
        }
      if (kind === "footprint" && (min[1] !== 0 || max[1] !== 0)) {
        fail(
          "asset.footprint-y",
          "a footprint lies at Y = 0: both Y values must be 0",
          {
            expected: "y = 0 for both corners",
            actual: `${min[1]} and ${max[1]}`,
          },
        );
        return null;
      }
      return { min, max };
    };
    const bounds = check("bounds", node.bounds);
    const footprint = check("footprint", node.footprint);
    if (!ok() || !appearance) return undefined;
    const rf = ctx.peek<ResolvedRig>(appearance.rig);
    const bones = new Set(rf?.bones.map((b) => b.name));
    const owners = appearance.layers.flatMap((l) =>
      [...l.parts, ...l.sublayers.flatMap((s) => s.parts)].map(
        (p) => p.component,
      ),
    );
    const components = node.components ?? [...new Set(["", ...owners])];
    const known = new Set(components);
    if (known.size !== components.length || !known.has(""))
      fail(
        "asset.components",
        "'components' must list each component path once, the root \"\" included",
      );
    for (const c of components) {
      const at = c.lastIndexOf("/");
      if (at >= 0 && !known.has(c.slice(0, at)))
        fail("asset.components", `component '${c}' has no declared parent`, {
          member: c,
        });
    }
    for (const c of new Set(owners))
      if (!known.has(c))
        fail(
          "asset.components",
          `a part belongs to the undeclared component '${c}'`,
          { member: c },
        );
    const seen = new Set<string>();
    const regions = (node.regions ?? []).map((r) => {
      const ref = r.component ? `${r.component}:${r.id}` : r.id;
      if (seen.has(ref) || !known.has(r.component) || !bones.has(r.bone))
        fail(
          "asset.region",
          `region '${ref}' is declared twice, or names an unknown component or bone`,
          { member: ref },
        );
      seen.add(ref);
      return { ...r, support: r.support === true };
    });
    const sets = node.compatibility ?? [];
    if (sets.some((s) => s.trim() === ""))
      fail(
        "asset.compatibility",
        "every compatibility set id must be a nonempty string",
      );
    if (!ok()) return undefined;
    return {
      kind: "asset",
      id: node.id,
      name,
      document,
      appearance: appearance.id,
      rig: appearance.rig,
      contract: appearance.contract,
      bounds,
      footprint,
      components,
      regions,
      compatibility: [...new Set(sets)].sort(),
    };
  });
}
