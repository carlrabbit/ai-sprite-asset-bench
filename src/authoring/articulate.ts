// Binding a resolved physical asset to a concrete rig. Components follow the closest bound
// ancestor; a part's bone-local frame is inverse(rest bone world) * component rest frame, so the
// rest pose reproduces the authored assembly exactly. Authored frame regions become rig anchors.
// Nothing here moves geometry: it only states which joint carries what.

import { type BundleOptions, Bundler } from "../author/bundle";
import { type RigDef, rig } from "../author/values";
import {
  compose,
  type Frame,
  frameOf,
  invert,
  matrixToEuler,
  type Vec3,
} from "../realize/frames";
import type { AssetPiece, FlatAsset } from "./model";
import { AuthoringError } from "./types";

export interface Articulation {
  readonly rig: RigDef;
  readonly bindings?: Readonly<Record<string, string>>;
  readonly anchors?: Readonly<Record<string, string>>;
  /** Source naming of the rig and contract definitions (see `BundleOptions.locate`). */
  readonly locate?: BundleOptions["locate"];
}

export interface ArticulationReport {
  /** Declaration ids of the rig the parts are attached to and of its contract. */
  readonly rig: string;
  readonly contract: string;
  readonly components: readonly {
    readonly path: string;
    readonly bone: string;
    /** The component path carrying the binding, null for the default root bone. */
    readonly boundBy: string | null;
  }[];
  /** Anchors derived from authored frame regions (bone-local meters and degrees). */
  readonly anchors: readonly {
    readonly name: string;
    readonly bone: string;
    readonly region: string;
    readonly position: Vec3;
    readonly rotation: Vec3;
  }[];
}

export interface Articulated {
  /** The rig to attach to: the authored one, or a copy completed with the derived anchors. */
  readonly rig: RigDef;
  readonly report: Omit<ArticulationReport, "rig" | "contract">;
  /** Bone and bone-local placement of one flat piece or region of a component. */
  place(piece: Pick<AssetPiece, "component" | "frame">): {
    bone: string;
    position: Vec3;
    rotation: Vec3;
  };
}

const tidy = (v: Vec3): Vec3 =>
  v.map((x) => Math.round(x * 1e9) / 1e9 || 0) as unknown as Vec3;

/** A component frame (integer cm) in meters. */
const metric = (f: { r: Frame["r"]; t: Vec3 }): Frame => ({
  r: f.r,
  t: [f.t[0] / 100, f.t[1] / 100, f.t[2] / 100],
});

export function articulate(
  flat: FlatAsset,
  assetName: string,
  spec: Articulation,
): Articulated {
  const contract = spec.rig.contract;
  const bones = new Map(contract.bones.map((b) => [b.name, b.parent ?? null]));
  const root = contract.bones.find((b) => !b.parent)?.name;
  if (root === undefined)
    throw new AuthoringError(
      "articulation.no-root",
      `rig contract '${contract.key}' has no root bone`,
    );
  const rest = new Map(spec.rig.bones.map((b) => [b.name, b]));
  const worlds = new Map<string, Frame>();
  const world = (name: string, seen: string[] = []): Frame => {
    const have = worlds.get(name);
    if (have) return have;
    const b = rest.get(name);
    if (!b || !bones.has(name) || seen.includes(name))
      throw new AuthoringError(
        "articulation.rig",
        `rig '${spec.rig.key}' cannot place bone '${name}' of contract '${contract.key}'`,
        assetName,
      );
    const local = frameOf(b.position, b.rotation ?? [0, 0, 0]);
    const parent = bones.get(name);
    const out = parent ? compose(world(parent, [...seen, name]), local) : local;
    worlds.set(name, out);
    return out;
  };

  const relative = (path: string): string =>
    path === assetName ? "" : path.slice(assetName.length + 1);
  const paths = flat.components.map((c) => relative(c.path));
  const bindings = spec.bindings ?? {};
  for (const [path, bone] of Object.entries(bindings)) {
    if (!paths.includes(path))
      throw new AuthoringError(
        "articulation.unknown-component",
        `'${assetName}' binds component '${path}', which does not exist (components: ${paths.map((p) => `'${p}'`).join(", ")})`,
        path,
      );
    if (!bones.has(bone))
      throw new AuthoringError(
        "articulation.unknown-bone",
        `'${assetName}' binds component '${path}' to '${bone}', which is not a bone of contract '${contract.key}' (bones: ${[...bones.keys()].join(", ")})`,
        path,
      );
  }
  const boundTo = (rel: string): { bone: string; boundBy: string | null } => {
    let at: string | null = rel;
    while (at !== null) {
      const bone = bindings[at];
      if (bone !== undefined) return { bone, boundBy: at };
      const slash: number = at.lastIndexOf("/");
      at = slash >= 0 ? at.slice(0, slash) : at === "" ? null : "";
    }
    return { bone: root, boundBy: null };
  };

  const own = new Map((spec.rig.anchors ?? []).map((a) => [a.name, a]));
  const derived: Articulated["report"]["anchors"][number][] = [];
  for (const [name, ref] of Object.entries(spec.anchors ?? {})) {
    const declared = contract.anchors?.find((a) => a.name === name);
    if (!declared)
      throw new AuthoringError(
        "articulation.unknown-anchor",
        `'${assetName}' maps anchor '${name}', which contract '${contract.key}' does not declare`,
        name,
      );
    if (own.has(name))
      throw new AuthoringError(
        "articulation.anchor-conflict",
        `anchor '${name}' is declared by rig '${spec.rig.key}' and also mapped from region '${ref}'; keep one`,
        name,
      );
    const colon = ref.lastIndexOf(":");
    const qualified =
      colon < 0
        ? `${assetName}:${ref}`
        : `${assetName}/${ref.slice(0, colon)}:${ref.slice(colon + 1)}`;
    const region = flat.regions.find((r) => r.ref === qualified);
    if (region?.spec.kind !== "frame")
      throw new AuthoringError(
        region ? "articulation.not-a-frame" : "articulation.unknown-region",
        region
          ? `anchor '${name}' needs a frame region; '${ref}' is a ${region.spec.kind}`
          : `anchor '${name}' names unknown region '${ref}' (regions: ${flat.regions.map((r) => r.ref.slice(assetName.length).replace(/^[/:]/, "")).join(", ") || "none"})`,
        name,
      );
    const carrier = boundTo(relative(region.component)).bone;
    if (carrier !== declared.bone)
      throw new AuthoringError(
        "articulation.anchor-bone",
        `anchor '${name}' belongs to bone '${declared.bone}', but region '${ref}' is carried by bone '${carrier}'`,
        name,
      );
    const local = compose(invert(world(declared.bone)), metric(region.frame));
    derived.push({
      name,
      bone: declared.bone,
      region: ref,
      position: tidy(local.t),
      rotation: tidy(matrixToEuler(local.r)),
    });
  }

  return {
    rig:
      derived.length === 0
        ? spec.rig
        : rig({
            key: `${assetName}_rig`,
            contract,
            bones: spec.rig.bones,
            anchors: [
              ...(spec.rig.anchors ?? []),
              ...derived.map((a) => ({
                name: a.name,
                position: [...a.position] as [number, number, number],
                rotation: [...a.rotation] as [number, number, number],
              })),
            ],
            ...(spec.rig.chains ? { chains: spec.rig.chains } : {}),
          }),
    report: {
      components: paths.map((path) => ({ path, ...boundTo(path) })),
      anchors: derived,
    },
    place(piece) {
      const { bone } = boundTo(relative(piece.component));
      const local = compose(invert(world(bone)), metric(piece.frame));
      return {
        bone,
        position: tidy(local.t),
        rotation: tidy(matrixToEuler(local.r)),
      };
    },
  };
}

/** The declaration ids the bundler gives a rig and its contract. */
export function rigIds(
  source: string,
  def: RigDef,
  locate: BundleOptions["locate"],
): { rig: string; contract: string } {
  const b = new Bundler(source, locate ? { locate } : {});
  return { rig: b.add(def), contract: b.add(def.contract) };
}
