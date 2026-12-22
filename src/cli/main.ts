// `bun run asset -- <command>`: the non-MCP authoring surface. Every command writes one JSON
// document to stdout; failures exit non-zero with { ok:false, error:{ code, message } }. Native
// commands talk to the authenticated editor bridge directly; they never print the token.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { physicalAssetId } from "../author/bundle";
import {
  selectBundles,
  selectDefinitions,
  selectModel,
  selectModelOrAsset,
} from "../author/select";
import type { PhysicalAssetDef } from "../author/values";
import { type Authored, type AuthorRequest, author } from "../authoring/asset";
import {
  CATALOG_PATH,
  checkCatalog,
  generateCatalog,
  parseCatalog,
  staleRecords,
} from "../authoring/catalog";
import { catalogDerive } from "../authoring/derive";
import {
  checkCompatibility,
  discover,
  type PropertyOp,
  type Requirement,
  type ResolvedFacts,
} from "../authoring/discover";
import {
  projectPoint,
  projectSelection,
  selectFrames,
} from "../authoring/inspect";
import { formatJson } from "../authoring/json";
import { layerName } from "../authoring/lower";
import { type LoadedRegistry, loadRegistry } from "../authoring/registry";
import { assembleScene, type Scene } from "../authoring/scene";
import { sizeOf } from "../authoring/spatial";
import { AuthoringError, type Json, type Scalar } from "../authoring/types";
import { wireForTarget } from "../authoring/wire";
import {
  BridgeClient,
  BridgeUnavailable,
  endpointFromEnv,
} from "../mcp/client";
import { has, many, one, type Parsed, parseArgs, UsageError } from "./args";
import { DiskSource, diskImporter } from "./disk";

export interface Io {
  readonly cwd: string;
  readonly env: Record<string, string | undefined>;
  readonly repoRoot: string;
  out(text: string): void;
}

export const HELP = `bun run asset -- <command> [options]

Discovery (pure, no editor needed)
  vocabulary <categories|roles|facets|effects|kinds> [--filter text] [--facet id]
  discover [--kind k] [--category id] [--material id] [--provides role] [--text t] [--prop key:op:value]
           [--facet id=v1,v2 (hard, all)] [--facet-any id=v1,v2 (hard, any)] [--prefer id=v1,v2 (soft: matched/unspecified/mismatched)]
  describe <id>                         manifest, record, dependencies, resolved defaults
  compatible <id> [--param k=v] [--fits W,H,D [--any-orientation]] [--region role[:count]] [--prop key:op:value]
Resolution (pure)
  resolve  --use <id> [--param k=v ...] [--variant v] [--name n] [--detail] [--bundle-out file.json]
  resolve  --spec <source.ts#export>    a model, configurable model, configured use or physical asset
Sources with articulated assets and motion (resolve, inspect, realize)
  --source <source.ts[#export]> (repeatable, inside --workspace, default the current directory)
           rigs, clips, poses, compositions, profiles and physical assets; choose one target:
  --asset <key>          a physical asset of the sources (with --animation <name> | --pose <name>)
  --composition <name>   a composition; every physical asset it instances is built from source
  inspect  [model options] [--component path ...] [--region ref ...]   only the selected interfaces: frames, intent and region
           geometry (box: 8 corners, planar/face: 4 corners + normal, frame: origin/axes; designated support face)
           [--profile id]   with a selection: project its origin, corners and frame-axis tips through the profile
           [--project x,y,z [--profile id]]   asset-frame cm point -> origin-relative pixels and depth per view
  Model options: --workspace <dir> bounds the current production's own sources (default: the --spec file's directory,
           else the current directory). Selected sources are trusted TypeScript evaluated by Bun.
           --profile-source <source.ts[#export]> (repeatable, inside the workspace) adds source-owned declarations
           under workspace/<workspace-relative path>; select a profile by unique name or qualified id
           (workspace/profiles/a.ts#name) on preview/produce/inspect.
           --library <dir> is the separate reusable library root.
Catalog
  catalog generate | check | format
Native (needs the editor bridge: AI_SPRITE_BRIDGE_PORT / AI_SPRITE_BRIDGE_TOKEN)
  realize  <same model or source options> --key k [--replace] [--time s] [--static-inspection]
  evaluate --key k --times t,... [--instances a,b] [--joints all|a,b] [--events from,to] [--out file.json]
  preview  --key k --out file.png [--mode orientation|profile --profile id] [--views a,b] [--ppu n]
           [--orientations a,b] [--time s | --times t,...]
  preview  --key k --out name.apng --animate --profile id [--views a,b] [--orientations a,b] [--from s] [--to s] [--fps n]
           [--loop true|false] [--overwrite]   one registered APNG per view: name.<view>.apng
           (name.<orientation>.<view>.apng when the profile has several orientations)
  produce  --key k --out <new directory> [--profile id]
  release  --key k
Common: --library <dir> (default ./library)  --help
Exit status 0 = ok, 1 = failure, 2 = usage. Output is JSON.`;

const fail = (
  io: Io,
  code: string,
  message: string,
  extra: object = {},
  exit = 1,
): number => {
  io.out(
    `${JSON.stringify({ ok: false, error: { code, message, ...extra } }, null, 2)}\n`,
  );
  return exit;
};
const ok = (io: Io, body: object): number => {
  io.out(`${JSON.stringify({ ok: true, ...body }, null, 2)}\n`);
  return 0;
};

async function loadReg(io: Io, p: Parsed): Promise<LoadedRegistry> {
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

function parseValue(text: string): Json {
  try {
    return JSON.parse(text) as Json;
  } catch {
    return text;
  }
}
function paramsOf(p: Parsed): Record<string, Json> {
  const params: Record<string, Json> = {};
  for (const kv of many(p, "param")) {
    const i = kv.indexOf("=");
    if (i < 1) throw new UsageError(`--param expects name=value; got '${kv}'`);
    params[kv.slice(0, i)] = parseValue(kv.slice(i + 1));
  }
  return params;
}
function modelRequest(io: Io, p: Parsed): AuthorRequest {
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
  const profiles = many(p, "profile-source");
  const sources = profiles.length
    ? selectBundles(
        workspace,
        profiles,
        io.cwd,
        "workspace/",
        one(p, "library") ?? join(io.repoRoot, "library"),
      )
    : [];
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

const numbers = (text: string, flag: string): number[] => {
  const out = text.split(",").map(Number);
  if (text.trim() === "" || out.some((x) => !Number.isFinite(x)))
    throw new UsageError(`--${flag} expects numbers; got '${text}'`);
  return out;
};

const number = (p: Parsed, flag: string): number | undefined => {
  const v = one(p, flag);
  return v === undefined ? undefined : (numbers(v, flag)[0] as number);
};

/** What the model/source options select: one authored asset, or a scene assembled from sources. */
type Selection =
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

function select(io: Io, p: Parsed, reg: LoadedRegistry): Selection {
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
  const scale = one(p, "ppu")
    ? { pixelsPerUnit: number(p, "ppu") as number }
    : {};
  const options = { locate: selected.locate, production: scale };
  if (composition) {
    const scene = assembleScene(reg, {
      bundles: selected.bundles,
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
    bundles: assetOnly,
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

/** A scene target's declarations: production profiles and motion a caller can name. */
function sceneSummary(scene: Scene) {
  const names = (kind: string): string[] =>
    scene.bundle.declarations.filter((d) => d.kind === kind).map((d) => d.id);
  return {
    assets: scene.assets.map((a) => ({
      asset: a.lowered.assetId,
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

function summarize(a: Authored, detail: boolean): Record<string, unknown> {
  const b = a.flat.bounds;
  return {
    asset: a.lowered.assetId,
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

function factsOf(a: Authored): ResolvedFacts {
  const b = a.flat.bounds;
  const props: Record<string, Scalar> = {};
  for (const c of a.flat.components)
    if (c.path === a.name) Object.assign(props, c.properties);
  return {
    occupiedSizeCm: b ? (sizeOf(b) as [number, number, number]) : null,
    regions: a.flat.regions.map((r) => ({
      id: r.ref,
      role: r.spec.role,
      sizeCm: r.spec.size as [number, number, number],
    })),
    properties: props,
  };
}

function propPredicate(text: string): {
  key: string;
  op: PropertyOp;
  value: Scalar;
} {
  const [key, op, ...rest] = text.split(":");
  const raw = rest.join(":");
  if (!key || !op || raw === "")
    throw new UsageError(
      `--prop expects key:op:value (op eq|ne|gte|lte|gt|lt); got '${text}'`,
    );
  if (!["eq", "ne", "gte", "lte", "gt", "lt"].includes(op))
    throw new UsageError(`unknown comparison '${op}'`);
  const v = parseValue(raw);
  return {
    key,
    op: op as PropertyOp,
    value: (typeof v === "object" ? raw : v) as Scalar,
  };
}

async function bridge(io: Io): Promise<BridgeClient> {
  const e = endpointFromEnv(io.env);
  if (!e.ok) throw new BridgeUnavailable(e.code, e.message);
  const c = new BridgeClient(e.endpoint, { clientName: "asset-cli" });
  await c.open();
  return c;
}

/** The tracked catalog, refused when it does not match the manifests (never silently re-derived). */
function trackedRecords(io: Io, p: Parsed, reg: LoadedRegistry) {
  const root = resolve(
    io.cwd,
    one(p, "library") ?? join(io.repoRoot, "library"),
  );
  let text: string;
  try {
    text = readFileSync(join(root, CATALOG_PATH), "utf8");
  } catch {
    throw new AuthoringError(
      "catalog.missing",
      `${CATALOG_PATH} is missing; run 'bun run asset -- catalog generate'`,
    );
  }
  const records = parseCatalog(text);
  const stale = staleRecords(reg.library, records);
  if (stale.length)
    throw new AuthoringError(
      "catalog.stale",
      `${stale.slice(0, 5).join("; ")}; run 'bun run asset -- catalog generate'`,
    );
  return records;
}

export async function run(argv: readonly string[], io: Io): Promise<number> {
  let p: Parsed;
  try {
    p = parseArgs(argv);
  } catch (e) {
    return fail(io, "usage", (e as Error).message, {}, 2);
  }
  const cmd = p.positional[0];
  if (!cmd || cmd === "help" || has(p, "help")) {
    io.out(`${HELP}\n`);
    return cmd ? 0 : 2;
  }
  try {
    switch (cmd) {
      case "vocabulary": {
        const reg = await loadReg(io, p);
        const what = p.positional[1];
        const v = reg.vocab;
        const filter = one(p, "filter")?.toLowerCase();
        const pick = (
          m: ReadonlyMap<string, { id: string; definition: string }>,
        ): object[] =>
          [...m.values()]
            .filter(
              (t) =>
                !filter ||
                t.id.includes(filter) ||
                t.definition.toLowerCase().includes(filter),
            )
            .map((t) => ({ id: t.id, definition: t.definition }));
        if (what === "categories")
          return ok(io, { categories: pick(v.categories) });
        if (what === "roles")
          return ok(io, {
            roles: [...v.roles.values()]
              .filter((t) => !filter || t.id.includes(filter))
              .map((t) => ({
                id: t.id,
                primitive: t.primitive,
                definition: t.definition,
              })),
          });
        if (what === "effects") return ok(io, { effects: pick(v.effects) });
        if (what === "kinds") return ok(io, { kinds: pick(v.kinds) });
        if (what === "facets") {
          const f = one(p, "facet");
          if (f)
            return ok(io, {
              facet: f,
              values: pick(v.facets.get(f)?.values ?? new Map()),
            });
          return ok(io, {
            facets: [...v.facets.values()].map((x) => ({
              id: x.id,
              axis: x.axis,
              cardinality: x.cardinality,
              applicability: x.applicability,
            })),
          });
        }
        return fail(
          io,
          "usage",
          "vocabulary needs one of: categories, roles, facets, effects, kinds",
          {},
          2,
        );
      }
      case "discover": {
        const reg = await loadReg(io, p);
        const records = trackedRecords(io, p, reg);
        const text = one(p, "text")?.toLowerCase();
        const props = many(p, "prop").map(propPredicate);
        const facetMap = (flag: string): Record<string, string[]> =>
          Object.fromEntries(
            many(p, flag).map((kv) => {
              const i = kv.indexOf("=");
              if (i < 1)
                throw new UsageError(
                  `--${flag} expects id=value[,value]; got '${kv}'`,
                );
              return [kv.slice(0, i), kv.slice(i + 1).split(",")];
            }),
          );
        const hard = facetMap("facet");
        const anyOf = facetMap("facet-any");
        const soft = facetMap("prefer");
        const facets = {
          ...hard,
          ...Object.fromEntries(
            Object.entries(anyOf).map(([k, v]) => [k, { any: v }]),
          ),
        };
        const found = discover(records, reg.vocab, {
          ...(one(p, "kind") ? { kind: many(p, "kind") } : {}),
          ...(one(p, "category")
            ? { category: one(p, "category") as string }
            : {}),
          ...(one(p, "material")
            ? { material: one(p, "material") as string }
            : {}),
          ...(one(p, "provides")
            ? { provides: one(p, "provides") as string }
            : {}),
          ...(props.length ? { properties: props } : {}),
          ...(Object.keys(facets).length ? { facets } : {}),
          ...(Object.keys(soft).length ? { prefer: soft } : {}),
        }).filter(
          (c) =>
            !text ||
            c.id.includes(text) ||
            (c.summary ?? "").toLowerCase().includes(text),
        );
        return ok(io, { count: found.length, candidates: found });
      }
      case "describe": {
        const id = p.positional[1];
        if (!id)
          return fail(io, "usage", "describe needs a reusable id", {}, 2);
        const reg = await loadReg(io, p);
        const m = reg.library.byId.get(id);
        if (!m) return fail(io, "describe.unknown", `unknown reusable '${id}'`);
        const dependents = reg.library.manifests
          .filter((x) => x.manifest.uses?.includes(id))
          .map((x) => x.manifest.id);
        return ok(io, {
          manifest: m.manifest,
          path: m.path,
          record: trackedRecords(io, p, reg).find((r) => r.id === id),
          used_by: dependents,
        });
      }
      case "compatible": {
        const id = p.positional[1];
        if (!id)
          return fail(io, "usage", "compatible needs a reusable id", {}, 2);
        const reg = await loadReg(io, p);
        const req: Requirement[] = [];
        const fits = one(p, "fits");
        if (fits) {
          const v = fits.split(",").map(Number);
          if (v.length !== 3 || v.some((x) => !Number.isFinite(x)))
            throw new UsageError("--fits expects W,H,D in cm");
          req.push({
            type: "fits_within",
            sizeCm: v as unknown as [number, number, number],
            ...(has(p, "any-orientation") ? { anyOrientation: true } : {}),
          });
        }
        for (const r of many(p, "region")) {
          const [role, count] = r.split(":");
          req.push({
            type: "region",
            role: role as string,
            ...(count ? { count: Number(count) } : {}),
          });
        }
        for (const t of many(p, "prop")) {
          const x = propPredicate(t);
          req.push({ type: "property", key: x.key, op: x.op, value: x.value });
        }
        if (req.length === 0)
          throw new UsageError("give at least one of --fits, --region, --prop");
        let facts: ResolvedFacts | null = null;
        let note: string | undefined;
        try {
          facts = factsOf(
            author(reg, { use: id, parameters: paramsOf(p), name: "probe" }),
          );
        } catch (e) {
          note = (e as Error).message;
        }
        const r = checkCompatibility(facts, req, reg.vocab);
        return ok(io, {
          id,
          compatible: r.compatible,
          verdicts: r.verdicts,
          ...(note ? { unresolved: note } : {}),
        });
      }
      case "resolve":
      case "inspect": {
        const reg = await loadReg(io, p);
        const chosen = select(io, p, reg);
        if (chosen.kind === "scene" && !chosen.authored) {
          const bundleOut = one(p, "bundle-out");
          if (bundleOut) {
            mkdirSync(dirname(resolve(io.cwd, bundleOut)), { recursive: true });
            writeFileSync(
              resolve(io.cwd, bundleOut),
              `${JSON.stringify(chosen.scene.bundle)}\n`,
            );
          }
          return ok(io, {
            target: chosen.target,
            ...sceneSummary(chosen.scene),
          });
        }
        const a = chosen.authored as Authored;
        const bundleOut = one(p, "bundle-out");
        if (bundleOut) {
          // the data-only declarations, e.g. for the editor's own import action
          mkdirSync(dirname(resolve(io.cwd, bundleOut)), { recursive: true });
          writeFileSync(
            resolve(io.cwd, bundleOut),
            `${JSON.stringify(chosen.kind === "scene" ? chosen.scene.bundle : a.lowered.bundle)}\n`,
          );
        }
        if (cmd === "inspect") {
          const comps = many(p, "component");
          const regs = many(p, "region");
          const point = one(p, "project");
          const selected =
            comps.length || regs.length
              ? selectFrames(a.flat, { components: comps, regions: regs })
              : null;
          const body: Record<string, unknown> = {
            asset: a.lowered.assetId,
            ...(selected ? { selection: selected } : {}),
          };
          // Selected geometry (corners, origins, frame axes) is projected when a profile is named.
          if (selected && one(p, "profile"))
            body.selection_projection = projectSelection(
              a.lowered.model,
              one(p, "profile") as string,
              selected,
            );
          if (point) {
            const xyz = point.split(",").map(Number);
            if (xyz.length !== 3 || xyz.some((x) => !Number.isFinite(x)))
              throw new UsageError("--project expects x,y,z in cm");
            body.projection = projectPoint(
              a.lowered.model,
              one(p, "profile") ?? a.lowered.profile,
              xyz as [number, number, number],
            );
          }
          if (comps.length || regs.length || point) return ok(io, body);
        }
        return ok(io, summarize(a, cmd === "inspect" || has(p, "detail")));
      }
      case "catalog": {
        const sub = p.positional[1];
        const root = resolve(
          io.cwd,
          one(p, "library") ?? join(io.repoRoot, "library"),
        );
        const reg = await loadReg(io, p);
        const tech = catalogDerive(reg);
        const file = join(root, CATALOG_PATH);
        if (sub === "generate") {
          writeFileSync(file, generateCatalog(reg.library, tech));
          return ok(io, {
            wrote: CATALOG_PATH,
            records: reg.library.manifests.length,
          });
        }
        if (sub === "check") {
          let tracked: string | null = null;
          try {
            tracked = readFileSync(file, "utf8");
          } catch {}
          const c = checkCatalog(reg.library, tracked, tech);
          return c.ok
            ? ok(io, { records: reg.library.manifests.length })
            : fail(io, "catalog.stale", c.problems.join("; "), {
                problems: c.problems,
              });
        }
        if (sub === "format") {
          const changed: string[] = [];
          for (const m of reg.library.manifests) {
            const path = join(root, m.path);
            const text = readFileSync(path, "utf8");
            const formatted = formatJson(JSON.parse(text));
            if (formatted !== text.replace(/\r\n/g, "\n")) {
              writeFileSync(path, formatted);
              changed.push(m.path);
            }
          }
          return ok(io, { reformatted: changed });
        }
        return fail(
          io,
          "usage",
          "catalog needs generate, check or format",
          {},
          2,
        );
      }
      case "realize": {
        const key = one(p, "key");
        if (!key) throw new UsageError("realize needs --key");
        const reg = await loadReg(io, p);
        const chosen = select(io, p, reg);
        const animation = one(p, "animation");
        const pose = one(p, "pose");
        const time = number(p, "time");
        const target = {
          ...(chosen.kind === "scene"
            ? chosen.target
            : { kind: "asset", id: chosen.authored.lowered.assetId }),
          ...(animation ? { animation } : {}),
          ...(pose ? { pose } : {}),
          ...(time !== undefined ? { time } : {}),
        };
        const wire =
          chosen.kind === "model"
            ? chosen.authored.wire
            : chosen.scene.wire &&
              wireForTarget(chosen.scene.wire, chosen.scene.bundle, target);
        const c = await bridge(io);
        try {
          const r = (await c.call("realize", {
            bundle:
              chosen.kind === "scene"
                ? chosen.scene.bundle
                : chosen.authored.lowered.bundle,
            target,
            key,
            ...(has(p, "static-inspection")
              ? { options: { staticInspection: true } }
              : {}),
            ...(has(p, "replace") ? { replace: true } : {}),
            ...(wire ? { authoring: wire } : {}),
          })) as { ok: boolean };
          const body = {
            ...(chosen.authored
              ? { authored: summarize(chosen.authored, false) }
              : chosen.kind === "scene"
                ? { authored: sceneSummary(chosen.scene) }
                : {}),
            result: r,
          };
          if (!r.ok)
            return fail(
              io,
              "realize.failed",
              JSON.stringify(
                (r as { failure?: { message?: string } }).failure?.message ?? r,
              ),
              body,
            );
          return ok(io, body);
        } finally {
          c.close();
        }
      }
      case "evaluate": {
        const key = one(p, "key");
        const times = one(p, "times");
        if (!key || times === undefined)
          throw new UsageError("evaluate needs --key and --times t,...");
        const events = one(p, "events");
        const range = events ? numbers(events, "events") : null;
        if (range && range.length !== 2)
          throw new UsageError("--events expects from,to");
        const instances = one(p, "instances")?.split(",");
        const joints = one(p, "joints");
        const inspect =
          instances || joints
            ? {
                ...(instances ? { instances } : {}),
                ...(joints
                  ? { joints: joints === "all" ? "all" : joints.split(",") }
                  : {}),
              }
            : undefined;
        const c = await bridge(io);
        try {
          const r = (await c.call("evaluate", {
            key,
            times: numbers(times, "times"),
            ...(range ? { events: { from: range[0], to: range[1] } } : {}),
            ...(inspect ? { inspect } : {}),
          })) as { ok: boolean; failure?: { message?: string } };
          if (!r.ok)
            return fail(
              io,
              "evaluate.failed",
              String(r.failure?.message ?? "evaluation failed"),
              { result: r },
            );
          const out = one(p, "out");
          if (out) {
            const abs = resolve(io.cwd, out);
            mkdirSync(dirname(abs), { recursive: true });
            writeFileSync(abs, `${JSON.stringify(r)}\n`, { flag: "wx" });
            return ok(io, { file: abs });
          }
          return ok(io, { evaluation: r });
        } finally {
          c.close();
        }
      }
      case "preview": {
        const key = one(p, "key");
        const out = one(p, "out");
        if (!key || !out)
          throw new UsageError("preview needs --key and --out <file.png>");
        const time = number(p, "time");
        const times = one(p, "times");
        const animated = has(p, "animate");
        const loop = one(p, "loop");
        if (loop !== undefined && loop !== "true" && loop !== "false")
          throw new UsageError("--loop expects true or false");
        const c = await bridge(io);
        try {
          const mode =
            one(p, "mode") ??
            (animated || time !== undefined || times !== undefined
              ? "profile"
              : "orientation");
          const range = {
            ...(number(p, "from") !== undefined
              ? { from: number(p, "from") }
              : {}),
            ...(number(p, "to") !== undefined ? { to: number(p, "to") } : {}),
            ...(number(p, "fps") !== undefined
              ? { fps: number(p, "fps") }
              : {}),
            ...(loop !== undefined ? { loop: loop === "true" } : {}),
          };
          const r = (await c.call("preview", {
            key,
            mode,
            ...(one(p, "profile") ? { profile: one(p, "profile") } : {}),
            ...(one(p, "views")
              ? { views: (one(p, "views") as string).split(",") }
              : {}),
            ...(one(p, "orientations")
              ? {
                  orientations: (one(p, "orientations") as string).split(","),
                }
              : {}),
            ...(one(p, "ppu") ? { pixelsPerUnit: Number(one(p, "ppu")) } : {}),
            ...(animated
              ? { animate: range }
              : { includeViews: !has(p, "no-views") }),
            ...(time !== undefined ? { time } : {}),
            ...(times !== undefined ? { times: numbers(times, "times") } : {}),
            ...(has(p, "sheet") ? { sheet: true } : {}),
          })) as {
            ok: boolean;
            failure?: { message?: string };
            preview?: {
              sheet?: { png: string; width: number; height: number };
              profile?: { orientations: unknown[] };
              views: {
                name: string;
                orientation: string;
                timeIndex: number;
                time: number | null;
                width: number;
                height: number;
                png?: string;
                coveredPixels: number;
                offset: readonly number[];
              }[];
              animations?: {
                name: string;
                orientation: string;
                width: number;
                height: number;
                offset: readonly number[];
                timing: object;
                apng: string;
              }[];
            };
          };
          if (!r.ok || !r.preview)
            return fail(
              io,
              "preview.failed",
              String(r.failure?.message ?? "preview failed"),
              { result: r },
            );
          const abs = resolve(io.cwd, out);
          mkdirSync(dirname(abs), { recursive: true });
          const pv = r.preview;
          // file names carry the orientation only when the profile has more than one
          const many = (pv.profile?.orientations.length ?? 1) > 1;
          const named = (x: { name: string; orientation: string }) =>
            many ? `${x.orientation}.${x.name}` : x.name;
          if (pv.animations) {
            const ext = /\.a?png$/i.exec(abs)?.[0] ?? ".apng";
            const stem = abs.replace(/\.a?png$/i, "");
            const files = pv.animations.map((a) => ({
              file: `${stem}.${named(a)}${ext}`,
              a,
            }));
            const flag = has(p, "overwrite") ? "w" : "wx";
            const taken = files.filter((f) => existsSync(f.file));
            if (flag === "wx" && taken.length > 0)
              return fail(
                io,
                "preview.output-exists",
                `${taken.map((f) => f.file).join(", ")} already exists; pass --overwrite to replace`,
              );
            for (const f of files)
              writeFileSync(f.file, Buffer.from(f.a.apng, "base64"), { flag });
            return ok(io, {
              animations: files.map(({ file, a }) => ({
                file,
                view: a.name,
                orientation: a.orientation,
                width: a.width,
                height: a.height,
                offset: a.offset,
                timing: a.timing,
              })),
            });
          }
          const written: string[] = [];
          if (pv.sheet) {
            writeFileSync(abs, Buffer.from(pv.sheet.png, "base64"));
            written.push(abs);
          }
          const base = abs.replace(/\.png$/i, "");
          const timed = new Set(pv.views.map((v) => v.timeIndex)).size > 1;
          for (const v of pv.views)
            if (v.png) {
              const stamp = timed ? `.t${v.timeIndex}` : "";
              const f =
                pv.sheet || pv.views.length > 1
                  ? `${base}${stamp}.${named(v)}.png`
                  : abs;
              writeFileSync(f, Buffer.from(v.png, "base64"));
              if (!written.includes(f)) written.push(f);
            }
          return ok(io, {
            files: written,
            views: pv.views.map((v) => ({
              name: v.name,
              orientation: v.orientation,
              time: v.time,
              width: v.width,
              height: v.height,
              covered_pixels: v.coveredPixels,
              offset: v.offset,
            })),
          });
        } finally {
          c.close();
        }
      }
      case "produce": {
        const key = one(p, "key");
        const out = one(p, "out");
        if (!key || !out)
          throw new UsageError("produce needs --key and --out <new directory>");
        const profile = one(p, "profile");
        if (!profile)
          throw new UsageError(
            "produce needs --profile <production id> (an authored asset's default is '<asset name>_production')",
          );
        const c = await bridge(io);
        try {
          const r = (await c.call("produce", {
            key,
            profile,
            outputDir: isAbsolute(out) ? out : resolve(io.cwd, out),
          })) as { ok: boolean; message?: string; production?: object };
          return r.ok
            ? ok(io, { production: r.production })
            : fail(
                io,
                "produce.failed",
                String(
                  (r as { failure?: { message?: string } }).failure?.message ??
                    "production failed",
                ),
                { result: r },
              );
        } finally {
          c.close();
        }
      }
      case "release": {
        const key = one(p, "key");
        if (!key) throw new UsageError("release needs --key");
        const c = await bridge(io);
        try {
          const r = (await c.call("release", { key })) as {
            ok: boolean;
            message?: string;
          };
          return r.ok
            ? ok(io, { released: key })
            : fail(
                io,
                "release.failed",
                String(r.message ?? "release failed"),
                { result: r },
              );
        } finally {
          c.close();
        }
      }
      default:
        return fail(
          io,
          "usage",
          `unknown command '${cmd}'; run 'bun run asset -- help'`,
          {},
          2,
        );
    }
  } catch (e) {
    if (e instanceof UsageError) return fail(io, "usage", e.message, {}, 2);
    if (e instanceof AuthoringError)
      return fail(io, e.code, e.message, {
        ...(e.path ? { path: e.path } : {}),
        ...(e.details === undefined ? {} : { details: e.details }),
      });
    if (e instanceof BridgeUnavailable) return fail(io, e.code, e.message);
    return fail(io, "internal", e instanceof Error ? e.message : String(e));
  }
}
