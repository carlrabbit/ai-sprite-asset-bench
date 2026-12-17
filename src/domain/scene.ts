// Compositions: instances, placements, pose/clip references, alignment, follow/plant constraints
// and their statically decidable conflicts. Nothing here solves motion.

import { type Ctx, splitId, suggest } from "./context";
import type { InputOf } from "./declarations";
import type { DiagnosticExtras } from "./diagnostics";
import type { Vec3 } from "./math";
import type {
  ResolvedAppearance,
  ResolvedAsset,
  ResolvedComposition,
  ResolvedConstraint,
  ResolvedContract,
  ResolvedInstance,
  ResolvedRig,
} from "./model";
import { checkTerminalAnchor, resolveAnimation, resolvePose } from "./motion";
import { resolveAsset } from "./rigs";

interface InstInfo {
  readonly name: string;
  readonly contract: ResolvedContract;
  /** The instance's concrete rig, used for anchor rest offsets. */
  readonly rig: ResolvedRig | undefined;
}

export function resolveComposition(
  ctx: Ctx,
  node: InputOf<"composition">,
): ResolvedComposition | undefined {
  return ctx.cached(node.id, () => {
    const { document, name } = splitId(node.id);
    const decl = { declaration: node.id };
    let ok = true;
    const fail = (
      code: string,
      message: string,
      extras: DiagnosticExtras = {},
    ): void => {
      ctx.error(code, message, { ...decl, ...extras });
      ok = false;
    };

    // An instance whose own asset failed is declared but unusable: references to it are not "unknown".
    const seenName = new Set<string>();
    const noInstance = (
      id: string,
      what: string,
      known: Iterable<string>,
    ): void => {
      if (seenName.has(id)) ok = false;
      else
        fail(
          "composition.unknown-instance",
          `${what}: unknown instance '${id}'${suggest(id, known)}`,
        );
    };

    let explicit: number | null = null;
    if (node.duration !== undefined) {
      if (node.duration < 0)
        fail(
          "composition.duration",
          `composition duration must be nonnegative (found ${node.duration})`,
        );
      else explicit = node.duration;
    }

    // pass 1: instance names and their assets (forward references between instances are legal)
    const info = new Map<string, InstInfo>();
    const assets = new Map<string, ResolvedAsset>();
    for (const inst of node.instances) {
      if (seenName.has(inst.name)) {
        fail(
          "composition.duplicate-instance",
          `instance '${inst.name}' is declared twice`,
          { member: inst.name },
        );
        continue;
      }
      seenName.add(inst.name);
      const af = ctx.lookup(
        inst.asset,
        "asset",
        `instance '${inst.name}' asset`,
        { ...decl, member: inst.name },
      );
      const asset = af ? resolveAsset(ctx, af) : undefined;
      if (!asset) {
        ok = false;
        continue;
      }
      const contract = ctx.peek<ResolvedContract>(asset.contract);
      if (!contract) {
        ok = false;
        continue;
      }
      info.set(inst.name, {
        name: inst.name,
        contract,
        rig: ctx.peek<ResolvedRig>(asset.rig),
      });
      assets.set(inst.name, asset);
    }

    // pass 2: per-instance content
    const instances: ResolvedInstance[] = [];
    const alignEdges = new Map<string, string>();
    const done = new Set<string>();
    for (const inst of node.instances) {
      const me = info.get(inst.name);
      const asset = assets.get(inst.name);
      if (!me || !asset || done.has(inst.name)) continue;
      done.add(inst.name);
      const m = { ...decl, member: inst.name };
      let pose: string | null = null;
      let clip: ResolvedInstance["clip"] = null;
      let align: ResolvedInstance["align"] = null;
      if (inst.pose !== undefined) {
        const pf = ctx.lookup(
          inst.pose,
          "pose",
          `instance '${inst.name}' pose`,
          m,
        );
        const p = pf ? resolvePose(ctx, pf) : undefined;
        if (!p) ok = false;
        else if (p.contract !== asset.contract)
          fail(
            "motion.contract-mismatch",
            `pose '${p.name}' is for contract '${p.contract}' but instance '${inst.name}' uses rig contract '${asset.contract}'`,
            { ...m, expected: asset.contract, actual: p.contract },
          );
        else pose = p.id;
      }
      if (inst.play) {
        const { start } = inst.play;
        const af = ctx.lookup(
          inst.play.animation,
          "animation",
          `instance '${inst.name}' 'play'`,
          m,
        );
        const a = af ? resolveAnimation(ctx, af) : undefined;
        if (start < 0)
          fail(
            "composition.clip-start",
            `clip start time must be >= 0 (found ${start})`,
            m,
          );
        else if (!a) ok = false;
        else if (a.contract !== asset.contract)
          fail(
            "motion.contract-mismatch",
            `animation '${a.name}' is for contract '${a.contract}' but instance '${inst.name}' uses rig contract '${asset.contract}'`,
            { ...m, expected: asset.contract, actual: a.contract },
          );
        else clip = { animation: a.id, start, end: start + a.duration };
      }
      if (inst.align) {
        const { anchor, target: to } = inst.align;
        const target = info.get(to.instance);
        if (!me.contract.anchors.some((a) => a.name === anchor))
          fail(
            "composition.unknown-anchor",
            `align: '${anchor}' is not an anchor of this instance's rig contract '${me.contract.name}'${suggest(
              anchor,
              me.contract.anchors.map((a) => a.name),
            )}`,
            {
              ...m,
              expected: me.contract.anchors.map((a) => a.name).join(", "),
            },
          );
        else if (!target) noInstance(to.instance, "align", info.keys());
        else if (!target.contract.anchors.some((a) => a.name === to.anchor))
          fail(
            "composition.unknown-anchor",
            `align: instance '${target.name}' has no anchor '${to.anchor}'${suggest(
              to.anchor,
              target.contract.anchors.map((a) => a.name),
            )}`,
            {
              ...m,
              expected: target.contract.anchors.map((a) => a.name).join(", "),
            },
          );
        else {
          align = {
            anchor,
            targetInstance: target.name,
            targetAnchor: to.anchor,
          };
          alignEdges.set(inst.name, target.name);
        }
        if (inst.position || inst.rotation)
          fail(
            "composition.conflicting-placement",
            `instance '${inst.name}' has both 'align' and an explicit position/rotation; alignment determines the placement`,
            m,
          );
      }
      const app = ctx.peek<ResolvedAppearance>(asset.appearance);
      const position: Vec3 = inst.position ?? [0, 0, 0];
      const rotation: Vec3 = inst.rotation ?? [0, 0, 0];
      instances.push({
        name: inst.name,
        asset: asset.id,
        appearance: asset.appearance,
        rig: asset.rig,
        contract: asset.contract,
        position,
        rotation,
        pose,
        clip,
        align,
        partitions: app?.partitions ?? [],
      });
    }

    // align dependencies must be acyclic (instance level)
    const reportedAlign = new Set<string>();
    for (const start of alignEdges.keys()) {
      const path: string[] = [];
      let cur: string | undefined = start;
      while (cur !== undefined) {
        const at = path.indexOf(cur);
        if (at >= 0) {
          const cyc = path.slice(at);
          const key = [...cyc].sort().join(",");
          if (!reportedAlign.has(key)) {
            reportedAlign.add(key);
            fail(
              "composition.align-cycle",
              `align dependencies form a cycle: ${[...cyc, cyc[0]].join(" -> ")}`,
              { member: cyc[0] as string },
            );
          }
          break;
        }
        path.push(cur);
        cur = alignEdges.get(cur);
      }
    }

    // constraints
    const constraints: ResolvedConstraint[] = [];
    for (const c of node.constraints ?? []) {
      const inst = info.get(c.instance);
      if (!inst) {
        noInstance(c.instance, c.kind, info.keys());
        continue;
      }
      let good = true;
      if (!inst.contract.chains.some((x) => x.name === c.chain)) {
        fail(
          "composition.unknown-chain",
          `${c.kind}: '${c.chain}' is not an IK chain of instance '${inst.name}' (contract '${inst.contract.name}')${suggest(
            c.chain,
            inst.contract.chains.map((x) => x.name),
          )}`,
          {
            member: c.chain,
            expected: inst.contract.chains.map((x) => x.name).join(", "),
          },
        );
        good = false;
      }
      if (c.start < 0 || c.end < 0) {
        fail(
          "composition.constraint-time",
          `${c.kind} times must be nonnegative (found ${c.start}..${c.end})`,
        );
        good = false;
      } else if (c.start > c.end) {
        fail(
          "composition.constraint-time",
          `${c.kind} interval ${c.start}..${c.end} is reversed (start must not exceed end)`,
          { expected: "start <= end" },
        );
        good = false;
      }
      if (c.kind === "follow") {
        const ti = info.get(c.target.instance);
        if (!ti) {
          noInstance(c.target.instance, "follow", info.keys());
          good = false;
        } else if (
          !ti.contract.anchors.some((a) => a.name === c.target.anchor)
        ) {
          fail(
            "composition.unknown-anchor",
            `follow: instance '${ti.name}' has no anchor '${c.target.anchor}'${suggest(
              c.target.anchor,
              ti.contract.anchors.map((a) => a.name),
            )}`,
            { expected: ti.contract.anchors.map((a) => a.name).join(", ") },
          );
          good = false;
        }
        if (good && c.orient)
          checkTerminalAnchor(
            inst.contract,
            c.chain,
            c.orient.anchor,
            (code, message, extras) => {
              fail(code, message, extras);
              good = false;
            },
          );
        if (good)
          constraints.push({
            kind: "follow",
            instance: inst.name,
            chain: c.chain,
            targetInstance: c.target.instance,
            targetAnchor: c.target.anchor,
            start: c.start,
            end: c.end,
            ...(c.orient
              ? {
                  orient: {
                    anchor: c.orient.anchor,
                    offset: {
                      position: c.orient.offset?.position ?? [0, 0, 0],
                      rotation: c.orient.offset?.rotation ?? [0, 0, 0],
                    },
                  },
                }
              : {}),
          });
      } else if (good)
        constraints.push({
          kind: "plant",
          instance: inst.name,
          chain: c.chain,
          start: c.start,
          end: c.end,
        });
    }

    // overlapping constraints on one chain (closed intervals: touching endpoints overlap)
    for (let i = 0; i < constraints.length; i++) {
      for (let j = 0; j < i; j++) {
        const a = constraints[j] as ResolvedConstraint;
        const b = constraints[i] as ResolvedConstraint;
        if (
          a.instance === b.instance &&
          a.chain === b.chain &&
          a.start <= b.end &&
          b.start <= a.end
        )
          fail(
            "composition.constraint-conflict",
            `${b.kind} on ${b.instance}.${b.chain} during ${b.start}..${b.end} overlaps ${a.kind} ${a.start}..${a.end} on the same chain (intervals are inclusive); one chain cannot have competing constraints`,
            { member: `${b.instance}.${b.chain}` },
          );
      }
    }

    // cyclic follow dependencies between chains, at any instant
    const follows = constraints.filter(
      (c): c is Extract<ResolvedConstraint, { kind: "follow" }> =>
        c.kind === "follow",
    );
    const subtree = (contract: ResolvedContract, root: string): Set<string> => {
      const s = new Set([root]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const b of contract.bones)
          if (b.parent !== null && s.has(b.parent) && !s.has(b.name)) {
            s.add(b.name);
            changed = true;
          }
      }
      return s;
    };
    const reportedFollow = new Set<string>();
    for (const t of new Set(follows.map((f) => f.start))) {
      const active = follows.filter((f) => f.start <= t && t <= f.end);
      const edges = (f: (typeof active)[number]): (typeof active)[number][] => {
        const ti = info.get(f.targetInstance);
        const anchor = ti?.contract.anchors.find(
          (a) => a.name === f.targetAnchor,
        );
        if (!ti || !anchor) return [];
        return active.filter((d) => {
          if (d.instance !== f.targetInstance) return false;
          const ch = ti.contract.chains.find((x) => x.name === d.chain);
          if (!ch || !subtree(ti.contract, ch.root).has(anchor.bone))
            return false;
          // Position dependence, not mere subtree membership: a chain rotates about its root
          // joint, so an anchor sitting exactly on that pivot (root bone, zero local offset)
          // is not moved by the chain. Anything else in the subtree is, and an anchor whose
          // rest offset is unknown is conservatively treated as dependent.
          const rest = ti.rig?.anchors.find((a) => a.name === anchor.name);
          // an oriented follow also reads the anchor bone's rotation, pivot or not
          const onPivot =
            !f.orient &&
            anchor.bone === ch.root &&
            rest !== undefined &&
            rest.position.every((c) => c === 0);
          return !onPivot;
        });
      };
      const state = new Map<(typeof active)[number], 1 | 2>();
      const stack: (typeof active)[number][] = [];
      const visit = (f: (typeof active)[number]): void => {
        state.set(f, 1);
        stack.push(f);
        for (const d of edges(f)) {
          const s = state.get(d);
          if (s === 1) {
            const cyc = stack.slice(stack.indexOf(d));
            const key = cyc
              .map((x) => `${x.instance}.${x.chain}`)
              .sort()
              .join(",");
            if (!reportedFollow.has(key)) {
              reportedFollow.add(key);
              fail(
                "composition.follow-cycle",
                `follow constraints form a dependency cycle at time ${t}: ${[...cyc, d].map((x) => `${x.instance}.${x.chain}`).join(" -> ")} (a chain end cannot depend on its own result)`,
                {
                  member: `${d.instance}.${d.chain}`,
                  related: cyc
                    .filter((x) => x !== d)
                    .map((x) => `part of the cycle: ${x.instance}.${x.chain}`),
                },
              );
            }
          } else if (s === undefined) visit(d);
        }
        stack.pop();
        state.set(f, 2);
      };
      for (const f of active) if (!state.has(f)) visit(f);
    }

    if (!ok) return undefined;
    // inferred duration: latest clip end or constraint end; zero when static
    let inferred = 0;
    for (const i of instances)
      if (i.clip) inferred = Math.max(inferred, i.clip.end);
    for (const c of constraints) inferred = Math.max(inferred, c.end);
    return {
      kind: "composition",
      id: node.id,
      name,
      document,
      duration: explicit ?? inferred,
      durationInferred: explicit === null,
      instances,
      constraints,
    };
  });
}
