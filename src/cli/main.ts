// `bun run asset -- <command>`: the repository's offline interface. Operation results are one JSON
// document on stdout; failures exit non-zero with { ok:false, error:{ code, message } }. Help and
// `--format markdown` reference output are text. Source-based produce/preview and batch own their
// editor; --key commands talk to an explicitly configured bridge and never print the token.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { type Authored, author } from "../authoring/asset";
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
import type { LoadedRegistry } from "../authoring/registry";
import { sizeOf } from "../authoring/spatial";
import { AuthoringError, type Scalar } from "../authoring/types";
import {
  BridgeClient,
  BridgeUnavailable,
  endpointFromEnv,
} from "../bridge-client/client";
import { has, many, one, type Parsed, parseArgs, UsageError } from "./args";
import { commandByName, commandHelp, overview } from "./commands";
import {
  checkDestinations,
  checkManagedArgs,
  type ManagedCommand,
  type ManagedJob,
  type RunDependencies,
  runJobs,
  SOURCE_FLAGS,
  selectsSources,
} from "./managed";
import {
  OperationError,
  previewOperation,
  previewRequest,
  produceOperation,
  releaseOperation,
} from "./operations";
import {
  ReferenceTopicError,
  TOPICS,
  topicByName,
  topicText,
} from "./reference-topics";
import {
  authoredSummary,
  loadReg,
  numbers,
  paramsOf,
  parseValue,
  realizeRequest,
  sceneSummary,
  select,
  summarize,
} from "./select";

export interface Io {
  readonly cwd: string;
  readonly env: Record<string, string | undefined>;
  readonly repoRoot: string;
  out(text: string): void;
  /** Cancellation of a managed run (the process's interrupt signals); asked for only then. */
  interrupt?(): AbortSignal;
  /** Test seam: how managed jobs are resolved and hosted. */
  readonly managed?: RunDependencies;
}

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

async function withBridge<T>(
  io: Io,
  body: (client: BridgeClient) => Promise<T>,
): Promise<T> {
  const client = await bridge(io);
  try {
    return await body(client);
  } finally {
    client.close();
  }
}

/** Flags that select or configure sources; they have no meaning for a bridged key. */
const SOURCE_ONLY = [
  ...SOURCE_FLAGS,
  "param",
  "variant",
  "name",
  "profile-source",
  "animation",
  "pose",
];

function checkBridged(command: ManagedCommand, p: Parsed): void {
  const given = SOURCE_ONLY.filter((f) => has(p, f));
  if (given.length)
    throw new UsageError(
      `${command} takes either --key (a project of your bridged editor) or a source selection, not both (--${given.join(", --")})`,
    );
}

/** Run one source-based produce/preview against an editor owned by this invocation. */
async function oneShot(
  io: Io,
  command: ManagedCommand,
  argv: readonly string[],
  p: Parsed,
): Promise<number> {
  if (p.positional.length > 1)
    throw new UsageError(`unexpected argument '${p.positional[1]}'`);
  checkManagedArgs(command, p);
  const args = [...argv];
  args.splice(args.indexOf(command), 1);
  const job: ManagedJob = { id: command, command, args, parsed: p };
  const grants = checkDestinations(io.cwd, [job]);
  const signal = io.interrupt?.() ?? new AbortController().signal;
  const report = await runJobs([job], grants, io, signal, io.managed);
  const result = report.jobs[0]?.result;
  if (report.ok) return ok(io, result ?? {});
  io.out(
    `${JSON.stringify(
      {
        ok: false,
        error: report.error,
        ...(result ? { result } : {}),
        ...(report.cleanup ? { cleanup: report.cleanup } : {}),
      },
      null,
      2,
    )}\n`,
  );
  return report.error?.code === "usage" ? 2 : 1;
}

/** The job file: ordered, uniquely named, source-based produce argument arrays. */
function parseBatch(text: string): ManagedJob[] {
  const invalid = (message: string): never => {
    throw new UsageError(`invalid batch file: ${message}`);
  };
  let file: unknown;
  try {
    file = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch (e) {
    invalid((e as Error).message);
  }
  const keys = (v: unknown, allowed: readonly string[]): boolean =>
    typeof v === "object" &&
    v !== null &&
    !Array.isArray(v) &&
    Object.keys(v).every((k) => allowed.includes(k));
  const jobs = (file as { jobs?: unknown } | null)?.jobs;
  if (!keys(file, ["jobs"]) || !Array.isArray(jobs) || jobs.length === 0)
    invalid('expected {"jobs":[...]} with at least one job');
  const ids = new Set<string>();
  return (jobs as unknown[]).map((raw, index) => {
    const job = raw as { id?: unknown; args?: unknown };
    if (
      !keys(raw, ["id", "args"]) ||
      typeof job.id !== "string" ||
      job.id === "" ||
      !Array.isArray(job.args) ||
      !job.args.every((a) => typeof a === "string")
    )
      invalid(
        `job ${index + 1} needs a nonempty string 'id' and a string array 'args'`,
      );
    const id = job.id as string;
    const args = job.args as string[];
    if (ids.has(id)) invalid(`duplicate job id '${id}'`);
    ids.add(id);
    try {
      const parsed = parseArgs(args);
      if (parsed.positional.length)
        throw new UsageError(
          `unexpected argument '${parsed.positional[0]}' (args are produce options only, without a command name)`,
        );
      if (has(parsed, "help"))
        throw new UsageError("--help is not a job option");
      checkManagedArgs("produce", parsed);
      return { id, command: "produce" as const, args, parsed };
    } catch (e) {
      if (e instanceof UsageError) return invalid(`job '${id}': ${e.message}`);
      throw e;
    }
  });
}

async function batch(io: Io, p: Parsed): Promise<number> {
  const extra = [...p.flags.keys()].filter((f) => f !== "file");
  if (extra.length || p.positional.length > 1)
    throw new UsageError("batch takes only --file <jobs.json>");
  const file = one(p, "file");
  if (!file) throw new UsageError("batch needs --file <jobs.json>");
  let text: string;
  try {
    text = readFileSync(resolve(io.cwd, file), "utf8");
  } catch (e) {
    return fail(io, "batch.unreadable", (e as Error).message);
  }
  const jobs = parseBatch(text);
  const grants = checkDestinations(io.cwd, jobs);
  const signal = io.interrupt?.() ?? new AbortController().signal;
  const report = await runJobs(jobs, grants, io, signal, io.managed);
  io.out(`${JSON.stringify({ schema_version: 1, ...report }, null, 2)}\n`);
  return report.ok ? 0 : 1;
}

function reference(io: Io, p: Parsed): number {
  const format = one(p, "format") ?? "json";
  const extra = [...p.flags.keys()].filter((f) => f !== "format");
  if ((format !== "json" && format !== "markdown") || extra.length)
    throw new UsageError(
      "reference takes [<topic>] [--format json|markdown]; see 'help reference'",
    );
  if (p.positional.length > 2)
    throw new UsageError("reference takes one topic");
  const describe = (t: (typeof TOPICS)[number]) => ({
    name: t.name,
    title: t.title,
    summary: t.summary,
    sources: t.sources.map((s) => s.path),
  });
  const name = p.positional[1];
  if (name === undefined) {
    if (format === "json") return ok(io, { topics: TOPICS.map(describe) });
    io.out(
      `# AI Sprite Asset Bench reference\n\nRetrieve a topic with \`bun run asset -- reference <topic> --format markdown\`.\n\n| Topic | Contents |\n|---|---|\n${TOPICS.map((t) => `| ${t.name} | ${t.summary} |`).join("\n")}\n`,
    );
    return 0;
  }
  const topic = topicByName(name);
  if (!topic)
    return fail(
      io,
      "reference.unknown-topic",
      `unknown topic '${name}'; run 'bun run asset -- reference' (available: ${TOPICS.map((t) => t.name).join(", ")})`,
      {},
      2,
    );
  // always the documents of the bench checkout, never of the caller's directory
  const markdown = topicText(topic, (path) => {
    try {
      return readFileSync(join(io.repoRoot, path), "utf8");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  });
  if (format === "json") return ok(io, { topic: describe(topic), markdown });
  io.out(`${markdown}\n`);
  return 0;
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
    const topic = cmd === "help" ? p.positional[1] : cmd;
    if (topic === undefined) {
      io.out(`${overview()}\n`);
      return cmd || has(p, "help") ? 0 : 2;
    }
    const command = commandByName(topic);
    if (!command)
      return fail(
        io,
        "usage",
        `unknown command '${topic}'; run 'bun run asset -- help'`,
        {},
        2,
      );
    io.out(`${commandHelp(command)}\n`);
    return 0;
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
        const request = realizeRequest(chosen, p);
        return await withBridge(io, async (c) => {
          const r = (await c.call("realize", {
            ...request,
            key,
            ...(has(p, "static-inspection")
              ? { options: { staticInspection: true } }
              : {}),
            ...(has(p, "replace") ? { replace: true } : {}),
          })) as { ok: boolean; failure?: { message?: string } };
          const authored = authoredSummary(chosen);
          const body = { ...(authored ? { authored } : {}), result: r };
          if (!r.ok)
            return fail(
              io,
              "realize.failed",
              JSON.stringify(r.failure?.message ?? r),
              body,
            );
          return ok(io, body);
        });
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
        if (selectsSources(p)) return await oneShot(io, "preview", argv, p);
        const key = one(p, "key");
        const out = one(p, "out");
        if (!key || !out)
          throw new UsageError(
            "preview needs --out <file.png> and a source selection or --key",
          );
        checkBridged("preview", p);
        const request = previewRequest(p);
        return await withBridge(io, async (c) =>
          ok(
            io,
            await previewOperation(c, key, request, {
              cwd: io.cwd,
              out,
              overwrite: has(p, "overwrite"),
              replaceStills: true,
            }),
          ),
        );
      }
      case "produce": {
        if (selectsSources(p)) return await oneShot(io, "produce", argv, p);
        const key = one(p, "key");
        const out = one(p, "out");
        if (!key || !out)
          throw new UsageError(
            "produce needs --out <new directory> and a source selection or --key",
          );
        checkBridged("produce", p);
        const profile = one(p, "profile");
        if (!profile)
          throw new UsageError(
            "produce --key needs --profile <production id> (an authored asset's default is '<asset name>_production')",
          );
        return await withBridge(io, async (c) => {
          const produced = await produceOperation(
            c,
            key,
            profile,
            isAbsolute(out) ? out : resolve(io.cwd, out),
          );
          return ok(io, produced);
        });
      }
      case "release": {
        const key = one(p, "key");
        if (!key) throw new UsageError("release needs --key");
        return await withBridge(io, async (c) => {
          await releaseOperation(c, key);
          return ok(io, { released: key });
        });
      }
      case "batch":
        return await batch(io, p);
      case "reference":
        return reference(io, p);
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
    if (e instanceof OperationError)
      return fail(io, e.code, e.message, e.extra);
    if (e instanceof ReferenceTopicError) return fail(io, e.code, e.message);
    return fail(io, "internal", e instanceof Error ? e.message : String(e));
  }
}
