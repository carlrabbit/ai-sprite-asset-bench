// `bun run asset -- <command>`: the non-MCP authoring surface. Every command writes one JSON
// document to stdout; failures exit non-zero with { ok:false, error:{ code, message } }. Native
// commands talk to the authenticated editor bridge directly; they never print the token.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import {
  type Authored,
  type AuthorRequest,
  type AuthorWorkspace,
  author,
} from "../authoring/asset";
import {
  CATALOG_PATH,
  checkCatalog,
  generateCatalog,
  parseCatalog,
  recordOf,
} from "../authoring/catalog";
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
import { type LoadedRegistry, loadRegistry } from "../authoring/registry";
import { sizeOf } from "../authoring/spatial";
import { AuthoringError, type Json, type Scalar } from "../authoring/types";
import { readClosure, workspaceKey } from "../authoring/voxels";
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
  resolve  --use <id> [--param k=v ...] [--variant v] [--name n] [--detail] [--dsl-out file]
  resolve  --spec <model.json>          inline component JSON instead of a reusable
  inspect  [model options] [--component path ...] [--region ref ...]   only the selected interfaces: frames, intent and region
           geometry (box: 8 corners, planar/face: 4 corners + normal, frame: origin/axes; designated support face)
           [--profile id]   with a selection: project its origin, corners and frame-axis tips through the profile
           [--project x,y,z [--profile id]]   asset-frame cm point -> origin-relative pixels and depth per view
  Model options: --workspace <dir> bounds the current production's own files (default: the --spec file's directory,
           else the current directory); relative voxel references in --spec resolve from the --spec file's directory,
           inside the workspace. --profile-source <file.voxel> (repeatable, inside the workspace) adds source-owned
           production documents with their import closure under the key workspace/<workspace-relative path>;
           select a profile by unique name or qualified id (workspace/profiles/a.voxel#name) on preview/produce/inspect.
           --library <dir> is the separate reusable library root.
Catalog
  catalog generate | check | format
Native (needs the editor bridge: AI_SPRITE_BRIDGE_PORT / AI_SPRITE_BRIDGE_TOKEN)
  realize  <same model options> --key k [--replace]
  preview  --key k --out file.png [--mode orientation|profile --profile id] [--views a,b] [--ppu n]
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
function modelRequest(io: Io, p: Parsed): AuthorRequest {
  const params: Record<string, Json> = {};
  for (const kv of many(p, "param")) {
    const i = kv.indexOf("=");
    if (i < 1) throw new UsageError(`--param expects name=value; got '${kv}'`);
    params[kv.slice(0, i)] = parseValue(kv.slice(i + 1));
  }
  const use = one(p, "use");
  const spec = one(p, "spec");
  const name = one(p, "name");
  const variant = one(p, "variant");
  // The workspace: the bounded root of the current production's own files (model JSON, geometry and
  // profile documents), separate from the reusable library. Default: the selected model's directory,
  // else the current directory.
  const specAbs = spec ? resolve(io.cwd, spec) : undefined;
  const wsRoot = resolve(
    io.cwd,
    one(p, "workspace") ?? (specAbs ? dirname(specAbs) : io.cwd),
  );
  const inWorkspace = (abs: string, what: string): string => {
    const rel = relative(wsRoot, abs);
    if (rel === "" || rel.startsWith("..") || isAbsolute(rel))
      throw new UsageError(
        `${what} '${abs}' is outside the workspace '${wsRoot}'; choose a workspace that contains it (--workspace <dir>)`,
      );
    return rel.split(sep).join("/");
  };
  const files = new DiskSource(wsRoot);
  const profileKeys = many(p, "profile-source").map((f) =>
    workspaceKey(inWorkspace(resolve(io.cwd, f), "profile source")),
  );
  const docs = profileKeys.length
    ? readClosure({ workspace: files }, profileKeys)
    : {};
  const production =
    one(p, "ppu") || profileKeys.length
      ? {
          ...(one(p, "ppu") ? { pixelsPerUnit: Number(one(p, "ppu")) } : {}),
          ...(profileKeys.length
            ? { documents: docs, profiles: [...new Set(profileKeys)] }
            : {}),
        }
      : undefined;
  if (specAbs) {
    const dir = inWorkspace(specAbs, "model source")
      .split("/")
      .slice(0, -1)
      .join("/");
    const workspace: AuthorWorkspace = { files, dir };
    return {
      inline: JSON.parse(readFileSync(specAbs, "utf8")) as Json,
      workspace,
      ...(name ? { name } : {}),
      ...(production ? { production } : {}),
    };
  }
  if (!use)
    throw new UsageError("give --use <reusable id> or --spec <model.json>");
  return {
    use,
    parameters: params,
    ...(variant ? { variant } : {}),
    ...(name ? { name } : {}),
    ...(production ? { production } : {}),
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
    partitions: a.flat.partitions,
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

const TECH =
  (reg: LoadedRegistry) =>
  (m: {
    manifest: {
      id: string;
      kind: string;
      parameters?: readonly {
        name: string;
        required?: boolean;
        default?: Json;
      }[];
    };
  }): Record<string, Json> | undefined => {
    if (
      !["fixed_model", "parametric_model", "assembly"].includes(m.manifest.kind)
    )
      return undefined;
    if (
      m.manifest.parameters?.some((p) => p.required && p.default === undefined)
    )
      return undefined;
    try {
      const a = author(reg, { use: m.manifest.id, name: "probe" });
      const b = a.flat.bounds;
      return {
        occupied_size_cm: b ? [...sizeOf(b)] : null,
        regions: a.flat.regions.length,
        pieces: a.flat.pieces.length,
      };
    } catch {
      return undefined;
    }
  };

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
        const records = parseCatalog(
          readFileSync(
            join(
              resolve(
                io.cwd,
                one(p, "library") ?? join(io.repoRoot, "library"),
              ),
              CATALOG_PATH,
            ),
            "utf8",
          ),
        );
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
          record: recordOf(m, TECH(reg)),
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
          const params = Object.fromEntries(
            many(p, "param").map((kv) => [
              kv.slice(0, kv.indexOf("=")),
              parseValue(kv.slice(kv.indexOf("=") + 1)),
            ]),
          );
          facts = factsOf(
            author(reg, { use: id, parameters: params, name: "probe" }),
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
        const a = author(reg, modelRequest(io, p));
        const dsl = one(p, "dsl-out");
        if (dsl) {
          mkdirSync(dirname(resolve(io.cwd, dsl)), { recursive: true });
          writeFileSync(resolve(io.cwd, dsl), a.lowered.modelText);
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
        const tech = TECH(reg);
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
        const a = author(reg, modelRequest(io, p));
        const c = await bridge(io);
        try {
          const r = (await c.call("realize", {
            snapshot: a.lowered.snapshot,
            entries: a.lowered.entries,
            target: { kind: "asset", id: a.lowered.assetId },
            key,
            ...(has(p, "replace") ? { replace: true } : {}),
            ...(a.wire ? { authoring: a.wire } : {}),
          })) as { ok: boolean };
          const body = { authored: summarize(a, false), result: r };
          if (!r.ok)
            return fail(
              io,
              "realize.failed",
              JSON.stringify((r as { message?: string }).message ?? r),
              body,
            );
          return ok(io, body);
        } finally {
          c.close();
        }
      }
      case "preview": {
        const key = one(p, "key");
        const out = one(p, "out");
        if (!key || !out)
          throw new UsageError("preview needs --key and --out <file.png>");
        const c = await bridge(io);
        try {
          const mode = one(p, "mode") ?? "orientation";
          const r = (await c.call("preview", {
            key,
            mode,
            ...(one(p, "profile") ? { profile: one(p, "profile") } : {}),
            ...(one(p, "views")
              ? { views: (one(p, "views") as string).split(",") }
              : {}),
            ...(one(p, "ppu") ? { pixelsPerUnit: Number(one(p, "ppu")) } : {}),
            includeViews: !has(p, "no-views"),
            ...(has(p, "sheet") ? { sheet: true } : {}),
          })) as {
            ok: boolean;
            message?: string;
            preview?: {
              sheet?: { png: string; width: number; height: number };
              views: {
                name: string;
                width: number;
                height: number;
                png?: string;
                coveredPixels: number;
                offset: readonly number[];
              }[];
            };
          };
          if (!r.ok || !r.preview)
            return fail(
              io,
              "preview.failed",
              String(r.message ?? "preview failed"),
              { result: r },
            );
          const abs = resolve(io.cwd, out);
          mkdirSync(dirname(abs), { recursive: true });
          const written: string[] = [];
          const pv = r.preview;
          if (pv.sheet) {
            writeFileSync(abs, Buffer.from(pv.sheet.png, "base64"));
            written.push(abs);
          }
          const base = abs.replace(/\.png$/i, "");
          for (const v of pv.views)
            if (v.png) {
              const f =
                pv.sheet || pv.views.length > 1 ? `${base}.${v.name}.png` : abs;
              writeFileSync(f, Buffer.from(v.png, "base64"));
              if (!written.includes(f)) written.push(f);
            }
          return ok(io, {
            files: written,
            views: pv.views.map((v) => ({
              name: v.name,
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
          const r = (await c.call(
            "produce",
            {
              key,
              profile,
              outputDir: isAbsolute(out) ? out : resolve(io.cwd, out),
            },
            600_000,
          )) as { ok: boolean; message?: string; production?: object };
          return r.ok
            ? ok(io, { production: r.production })
            : fail(
                io,
                "produce.failed",
                String(r.message ?? "production failed"),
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
      return fail(io, e.code, e.message, e.path ? { path: e.path } : {});
    if (e instanceof BridgeUnavailable) return fail(io, e.code, e.message);
    return fail(io, "internal", e instanceof Error ? e.message : String(e));
  }
}
