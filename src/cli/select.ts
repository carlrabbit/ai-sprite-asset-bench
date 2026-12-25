// What a command line selects: the reusable library, a model or source target and its summaries.
// Shared by the pure commands and the evaluation worker of managed runs.

import { dirname, join, resolve } from "node:path";
import { physicalAssetId } from "../author/bundle";
import {
  selectDefinitions,
  selectModel,
  selectModelOrAsset,
  selectProfiles,
} from "../author/select";
import type { PhysicalAssetDef } from "../author/values";
import { type Authored, type AuthorRequest, author } from "../authoring/asset";
import { layerName } from "../authoring/lower";
import { type LoadedRegistry, loadRegistry } from "../authoring/registry";
import { assembleScene, type Scene } from "../authoring/scene";
import { sizeOf } from "../authoring/spatial";
import { AuthoringError, type Json } from "../authoring/types";
import { wireForTarget } from "../authoring/wire";
import { compileBundle } from "../domain";
import type { Bundle } from "../domain/declarations";
import { resolveDeclarationId } from "../realize/plan";
import { many, one, type Parsed, UsageError } from "./args";
import { DiskSource, diskImporter } from "./disk";

export interface SelectIo {
  readonly cwd: string;
  readonly repoRoot: string;
}

export async function loadReg(
  io: SelectIo,
  p: Parsed,
): Promise<LoadedRegistry> {
  const root = resolve(
    io.cwd,
    one(p, "library") ?? join(io.repoRoot, "library"),
  );
  const reg = loadRegistry(new DiskSource(root), diskImporter(root));
  const errors = reg.diagnostics.filter((d) => d.severity === "error");
  if (errors.length > 0)
    throw new AuthoringError(
      "library.invalid",
      `the library has ${errors.length} error(s): ${errors
        .slice(0, 5)
        .map((d) => `${d.code}: ${d.message}`)
        .join("; ")}`,
    );
  return reg;
}

export function parseValue(text: string): Json {
  try {
    return JSON.parse(text) as Json;
  } catch {
    return text;
  }
}
export function paramsOf(p: Parsed): Record<string, Json> {
  const params: Record<string, Json> = {};
  for (const kv of many(p, "param")) {
    const i = kv.indexOf("=");
    if (i < 1) throw new UsageError(`--param expects name=value; got '${kv}'`);
    params[kv.slice(0, i)] = parseValue(kv.slice(i + 1));
  }
  return params;
}
/** The production profiles named by `--profile-source`, for either selection route. */
function profilesOf(io: SelectIo, p: Parsed, workspace: string): Bundle[] {
  const refs = many(p, "profile-source");
  if (refs.length === 0) return [];
  return selectProfiles(
    workspace,
    refs,
    io.cwd,
    "workspace/",
    one(p, "library") ?? join(io.repoRoot, "library"),
  );
}

function modelRequest(io: SelectIo, p: Parsed): AuthorRequest {
  const params = paramsOf(p);
  const use = one(p, "use");
  const spec = one(p, "spec");
  const name = one(p, "name");
  const variant = one(p, "variant");
  if ((use === undefined) === (spec === undefined))
    throw new UsageError(
      "give --use <reusable id> or --spec <source.ts#export>",
    );
  // The workspace: the bounded root of the current production's own sources, separate from the
  // reusable library. Default: the selected model's directory, else the current directory.
  const specFile = spec?.split("#")[0];
  const workspace = resolve(
    io.cwd,
    one(p, "workspace") ??
      (specFile ? dirname(resolve(io.cwd, specFile)) : io.cwd),
  );
  const sources = profilesOf(io, p, workspace);
  const production =
    one(p, "ppu") || sources.length
      ? {
          ...(one(p, "ppu") ? { pixelsPerUnit: Number(one(p, "ppu")) } : {}),
          ...(sources.length ? { sources } : {}),
        }
      : undefined;
  return {
    use: spec ? selectModel(workspace, spec, io.cwd) : (use as string),
    parameters: params,
    ...(variant ? { variant } : {}),
    ...(name ? { name } : {}),
    ...(production ? { production } : {}),
  };
}

export const numbers = (text: string, flag: string): number[] => {
  const out = text.split(",").map(Number);
  if (text.trim() === "" || out.some((x) => !Number.isFinite(x)))
    throw new UsageError(`--${flag} expects numbers; got '${text}'`);
  return out;
};

export const number = (p: Parsed, flag: string): number | undefined => {
  const v = one(p, flag);
  return v === undefined ? undefined : (numbers(v, flag)[0] as number);
};

/** What the model/source options select: one authored asset, or a scene assembled from sources. */
export type Selection =
  | { readonly kind: "model"; readonly authored: Authored }
  | {
      readonly kind: "scene";
      readonly scene: Scene;
      readonly target: { kind: "asset" | "composition"; id: string };
      /** The asset target's authored model, when the target is one asset. */
      readonly authored: Authored | null;
    };

/** The asset named by its local key, or by its qualified id when modules share the key. */
function findPhysical(
  defs: readonly PhysicalAssetDef[],
  name: string,
  locate: (file: string) => string,
): PhysicalAssetDef {
  const found = defs.filter((a) => {
    const id = physicalAssetId(a, locate);
    return [a.key, id, id.slice(id.indexOf("/") + 1)].includes(name);
  });
  if (found.length === 1) return found[0] as PhysicalAssetDef;
  const list = (from: readonly PhysicalAssetDef[]): string =>
    from.map((a) => physicalAssetId(a, locate)).join(", ") || "none";
  throw new AuthoringError(
    found.length ? "source.ambiguous-asset" : "source.unknown-asset",
    found.length
      ? `'${name}' names several physical assets; select one by qualified id: ${list(found)}`
      : `the sources define no physical asset '${name}' (available: ${list(defs)})`,
  );
}

export function select(
  io: SelectIo,
  p: Parsed,
  reg: LoadedRegistry,
): Selection {
  const refs = many(p, "source");
  const assetKey = one(p, "asset");
  const composition = one(p, "composition");
  const spec = one(p, "spec");
  const library = one(p, "library") ?? join(io.repoRoot, "library");
  const workspace = resolve(io.cwd, one(p, "workspace") ?? io.cwd);
  const picked = spec
    ? selectModelOrAsset(
        resolve(
          io.cwd,
          one(p, "workspace") ??
            dirname(resolve(io.cwd, spec.split("#")[0] as string)),
        ),
        spec,
        io.cwd,
      )
    : null;
  if (refs.length === 0 && !(picked && "asset" in picked)) {
    if (assetKey || composition)
      throw new UsageError("--asset and --composition need --source");
    return { kind: "model", authored: author(reg, modelRequest(io, p)) };
  }
  if (one(p, "use"))
    throw new UsageError("--use selects a library model; it takes no --source");
  if (picked && !("asset" in picked))
    throw new UsageError(
      "with --source, --spec must select a physical asset (or use --asset)",
    );
  if (
    [assetKey, composition, picked].filter((x) => x !== undefined && x !== null)
      .length !== 1
  )
    throw new UsageError(
      "choose exactly one target: --asset <key>, --composition <name> or --spec <physical asset>",
    );
  const selected = selectDefinitions(
    workspace,
    refs,
    io.cwd,
    "workspace/",
    library,
  );
  // profiles only: the target and its geometry come from --source alone
  const profiles = profilesOf(io, p, workspace);
  const scale = one(p, "ppu")
    ? { pixelsPerUnit: number(p, "ppu") as number }
    : {};
  const options = { locate: selected.locate, production: scale };
  if (composition) {
    const scene = assembleScene(reg, {
      bundles: [...selected.bundles, ...profiles],
      physical: selected.physical,
      ...options,
    });
    return {
      kind: "scene",
      scene,
      target: { kind: "composition", id: composition },
      authored: null,
    };
  }
  const def =
    picked && "asset" in picked
      ? picked.asset
      : findPhysical(selected.physical, assetKey as string, selected.locate);
  // only the target asset is built; compositions of other assets are not part of this scene
  const assetOnly = selected.bundles.map((b) => ({
    ...b,
    declarations: b.declarations.filter((d) => d.kind !== "composition"),
  }));
  const scene = assembleScene(reg, {
    bundles: [...assetOnly, ...profiles],
    physical: [def],
    ...options,
  });
  return {
    kind: "scene",
    scene,
    target: {
      kind: "asset",
      id: (scene.assets[0] as Authored).lowered.assetId,
    },
    authored: scene.assets[0] as Authored,
  };
}

/** The declared compatibility sets, omitted from a summary when the asset declares none. */
function compatibilityOf(a: Authored): { compatibility_sets?: string[] } {
  const sets = a.lowered.model.find("asset", a.lowered.assetId)?.compatibility;
  return sets?.length ? { compatibility_sets: [...sets] } : {};
}

/** A scene target's declarations: production profiles and motion a caller can name. */
export function sceneSummary(scene: Scene) {
  const names = (kind: string): string[] =>
    scene.bundle.declarations.filter((d) => d.kind === kind).map((d) => d.id);
  return {
    assets: scene.assets.map((a) => ({
      asset: a.lowered.assetId,
      ...compatibilityOf(a),
      profile: a.lowered.profile,
      articulation: a.lowered.articulation,
    })),
    compositions: names("composition"),
    animations: names("animation"),
    poses: names("pose"),
    profiles: names("production"),
    diagnostics: scene.diagnostics,
  };
}

export function summarize(
  a: Authored,
  detail: boolean,
): Record<string, unknown> {
  const b = a.flat.bounds;
  return {
    asset: a.lowered.assetId,
    ...compatibilityOf(a),
    profile: a.lowered.profile,
    profiles: a.lowered.profiles,
    occupied_size_cm: b ? sizeOf(b) : null,
    occupied_min_cm: b ? b.min : null,
    pieces: a.flat.pieces.length,
    partitions: a.flat.partitions.map((p) => ({
      ...p,
      layer: layerName(p.name),
    })),
    components: a.flat.components.map((c) => ({
      path: c.path,
      ...(c.use ? { use: c.use } : {}),
      bounds: c.bounds ? { min: c.bounds.min, max: c.bounds.max } : null,
      ...(c.intent ? { intent: c.intent } : {}),
      ...(c.placements.length ? { placements: c.placements } : {}),
    })),
    regions: a.flat.regions.map((r) => ({
      ref: r.ref,
      kind: r.spec.kind,
      role: r.spec.role,
      size_cm: r.spec.size,
      origin_cm: r.frame.t,
      ...(r.spec.support ? { support: true } : {}),
      ...(r.spec.stepCm ? { step_cm: r.spec.stepCm } : {}),
    })),
    appearance: a.appearance.report,
    ...(a.lowered.articulation ? { articulation: a.lowered.articulation } : {}),
    diagnostics: a.diagnostics,
    ...(detail
      ? {
          pieces_detail: a.flat.pieces.map((p, i) => ({
            part: a.lowered.partOfPiece[i],
            component: p.component,
            key: p.key,
            partition: p.partition,
            min_cm: p.box.min,
            max_cm: p.box.max,
            material: p.material,
            cell_cm: a.lowered.cellOfPiece[i],
          })),
        }
      : {}),
  };
}

/**
 * Refuses an unknown or ambiguous `--profile` of a physical target before any editor is needed,
 * with the codes the editor's operation would report.
 */
export function checkProfile(
  bundle: Bundle,
  profile: string,
  command: "produce" | "preview",
): void {
  const compiled = compileBundle(bundle);
  // a rejected bundle is reported in full by the operation itself
  if (!compiled.ok) return;
  const id = resolveDeclarationId(compiled.model, "production", profile);
  if (!id.ok)
    throw new AuthoringError(
      id.diagnostic.code.replace("realize.", `${command}.`),
      id.diagnostic.message,
    );
}

/** The `realize` operation's arguments for a selection (without the ownership key). */
export function realizeRequest(chosen: Selection, p: Parsed) {
  const animation = one(p, "animation");
  const pose = one(p, "pose");
  const time = number(p, "time");
  const target = {
    ...(chosen.kind === "scene"
      ? chosen.target
      : {
          kind: "asset" as const,
          id: chosen.authored.lowered.assetId,
        }),
    ...(animation ? { animation } : {}),
    ...(pose ? { pose } : {}),
    ...(time !== undefined ? { time } : {}),
  };
  const wire =
    chosen.kind === "model"
      ? chosen.authored.wire
      : chosen.scene.wire &&
        wireForTarget(chosen.scene.wire, chosen.scene.bundle, target);
  return {
    bundle:
      chosen.kind === "scene"
        ? chosen.scene.bundle
        : chosen.authored.lowered.bundle,
    target,
    ...(wire ? { authoring: wire } : {}),
  };
}

export const authoredSummary = (chosen: Selection) =>
  chosen.authored
    ? summarize(chosen.authored, false)
    : chosen.kind === "scene"
      ? sceneSummary(chosen.scene)
      : undefined;
