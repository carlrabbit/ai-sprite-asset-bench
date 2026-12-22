// MCP server definition: tools, resources and instructions over the official TypeScript SDK
// (@modelcontextprotocol/server). Protocol, negotiation, discovery, schemas and result content are
// the SDK's; compilation, native realization and rendering happen in the editor plugin and are
// reached through the typed bridge client. Domain failures are tool results (`isError` with a
// structured `failure`); malformed input is an SDK protocol error; bridge/editor problems are
// results with phase `bridge`.

import { mkdir } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { type AuthoringWire, wireForTarget } from "../authoring/wire";
import { BRIDGE_PROTOCOL, OPERATIONS } from "../bridge/protocol";
import { compatibility } from "../bridge/version";
import { BridgeClient, BridgeUnavailable, endpointFromEnv } from "./client";
import type { Evaluation } from "./evaluate";
import { writeOutputs } from "./output";
import {
  BUILD,
  REFERENCE_VERSION,
  referenceIndex,
  SERVER_NAME,
  SERVER_VERSION,
  TOPICS,
  topicByName,
} from "./reference";
import { evaluateSources } from "./sources";

export const TOOL_NAMES = [
  "status",
  "get_reference",
  "validate",
  "realize",
  "describe",
  "list_projects",
  "set_pose",
  "evaluate",
  "set_time",
  "save",
  "open",
  "release",
  "preview",
  "produce",
] as const;

const INSTRUCTIONS = `AI Sprite Asset Bench: author assets as TypeScript modules with your own file tools, then validate, realize and preview them in Blockbench.
Loop: get_reference (topic 'guide' first; 'modeling' and 'review' for method; 'api' for the authoring API; slices geometry, rigging, appearance, motion, composition, production) -> write .ts modules that import from "ai-sprite-asset-bench/author" -> validate (workspace directory + sources ["file.ts#export"] and/or model "file.ts#export" or a reusable library id) -> realize (target asset/composition, or just model; result 'key') -> preview (mode 'orientation' for the standard front/left/back/right rest-pose sheet, or profile '<production>' for a profile's views) -> refine sources and realize again with replace.
Sources are trusted code: the server evaluates the selected module (and whatever it imports) in a fresh Bun process. Selected files must lie inside the workspace; nothing is discovered. .bbmodel files are derived artifacts, never source.
Conventions: +Z is forward, +X is the anatomical left.
Production: produce {key, profile, outputDir} writes the engine-independent sprite package of a realized target (every authored layer/sublayer partition of every instance, each profile view and frame, as individual color [+ depth] PNGs plus manifest.json) directly into the NEW directory outputDir; the editor plugin must be allowed to write in outputDir's parent (File > Allow sprite production output folder...). No image data returns; atlas packing belongs to the game engine's import pipeline. Realize animated targets without staticInspection.
Preview is a deterministic offscreen color render of the realized native model (orthographic, common origin/scale, transparent PNG). A profile that requests depth still yields color only.
Motion is evaluated in continuous time (seconds), always from the definitions: realize an asset with target.animation (and optional target.time, default 0) or a composition (animated at its time 0 unless staticInspection:true); then evaluate {key, times[], events?} for exact scene samples (roots, anchors, clip clocks, IK/constraint outcomes; nonmutating), set_time {key, time} to move the editor playhead, and preview with time/times for a temporal contact sheet (one row per time, one column per view). Events are metadata only. Static pose tools (set_pose) end clip inspection.
Failures: tool results with isError carry failure {phase, code, message, diagnostics?}. Phase 'source' means selecting or evaluating your modules failed; phase 'bridge' means the editor is not connected (start Blockbench with the plugin and its bridge); get_reference and status work offline.`;

const failureSchema = z.looseObject({
  phase: z.string(),
  code: z.string(),
  message: z.string(),
  key: z.string().optional(),
  diagnostics: z.array(z.looseObject({})).optional(),
});
const outcomeShape = {
  ok: z
    .boolean()
    .describe(
      "true on success; false with `failure` on a domain or bridge failure",
    ),
  failure: failureSchema.optional(),
};

const sourceShape = {
  // Optional and tolerant of an object only so that removed textual requests reach the handler and
  // get an explicit 'source.textual-removed' instead of a generic schema error.
  workspace: z
    .union([z.string(), z.looseObject({})])
    .optional()
    .describe(
      "Required: workspace directory bounding the selected source files (absolute recommended; relative resolves against the server's working directory)",
    ),
  sources: z
    .array(z.string())
    .optional()
    .describe(
      "Trusted modules of domain definitions: 'file.ts#export' or 'file.ts' (all definitions). With 'model', these add source-owned declarations such as production profiles.",
    ),
  model: z
    .string()
    .optional()
    .describe(
      "A physical model: 'file.ts#export' inside the workspace, or a reusable id of the library",
    ),
  library: z
    .string()
    .optional()
    .describe("Reusable library root (default <workspace>/library)"),
  parameters: z
    .record(z.string(), z.unknown())
    .optional()
    .describe("Model configuration values"),
  variant: z.string().optional().describe("Model configuration variant"),
  name: z.string().optional().describe("Asset name of the model selection"),
  pixelsPerUnit: z
    .number()
    .positive()
    .optional()
    .describe("Pixel density of the model's generated production profile"),
};
/** Inputs of the removed textual source format, refused explicitly. */
const REMOVED_INPUTS = ["snapshot", "entries"] as const;

type Json = Record<string, unknown>;
interface ToolResult {
  [key: string]: unknown;
  content: (
    | { type: "text"; text: string }
    | { type: "image"; data: string; mimeType: string }
  )[];
  structuredContent: Json;
  isError?: boolean;
}

const text = (t: string) => ({ type: "text" as const, text: t });

function fmtDiag(d: Json): string {
  const at = d.declaration
    ? `${String(d.declaration)}${d.member ? `.${String(d.member)}` : ""} `
    : "";
  return `${at}${String(d.severity ?? "error")} ${String(d.code ?? "")}: ${String(d.message ?? "")}`;
}

function failureText(f: Json): string {
  const diags = Array.isArray(f.diagnostics) ? (f.diagnostics as Json[]) : [];
  const lines = [`${String(f.phase)}/${String(f.code)}: ${String(f.message)}`];
  for (const d of diags.slice(0, 40)) lines.push(`  ${fmtDiag(d)}`);
  if (diags.length > 40) lines.push(`  ... ${diags.length - 40} more`);
  return lines.join("\n");
}

function fail(
  phase: string,
  code: string,
  message: string,
  extra: Json = {},
): ToolResult {
  const failure = { phase, code, message, ...extra };
  return {
    content: [text(failureText(failure))],
    structuredContent: { ok: false, failure },
    isError: true,
  };
}

function bridgeFailure(e: unknown): ToolResult {
  if (e instanceof BridgeUnavailable) return fail("bridge", e.code, e.message);
  return fail(
    "bridge",
    "bridge.error",
    e instanceof Error ? e.message : String(e),
  );
}

/** Attach warnings raised while evaluating the model sources to the tool result. */
function withSourceWarnings(
  result: ToolResult,
  warnings: readonly object[] | undefined,
): ToolResult {
  if (!warnings?.length) return result;
  return {
    ...result,
    content: [
      ...result.content,
      text(
        `source warnings:\n${(warnings as Json[]).map((w) => `  ${fmtDiag(w)}`).join("\n")}`,
      ),
    ],
    structuredContent: {
      ...result.structuredContent,
      sourceWarnings: warnings,
    },
  };
}

/** A plugin outcome as a tool result (success summary text or failure). */
function outcome(result: unknown, summary: (r: Json) => string): ToolResult {
  const r = result as Json;
  if (r.ok === true)
    return { content: [text(summary(r))], structuredContent: r };
  const f = (r.failure ?? {
    phase: "bridge",
    code: "bridge.bad-result",
    message: "unexpected result from the editor",
  }) as Json;
  return {
    content: [text(failureText(f))],
    structuredContent: { ok: false, failure: f },
    isError: true,
  };
}

export interface ServerDeps {
  /** The bridge client, or the reason it cannot exist (configuration problem). */
  readonly bridge:
    | BridgeClient
    | { readonly code: string; readonly message: string };
  readonly cwd?: string;
}

/** Build the server. Nothing connects to the editor until a tool needs it. */
export function createMcpServer(deps: ServerDeps): McpServer {
  const cwd = deps.cwd ?? process.cwd();
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION }, {
    capabilities: { tools: {}, resources: {} },
    instructions: INSTRUCTIONS,
  } as never);

  async function viaBridge(
    op: string,
    args: unknown,
    summary: (r: Json) => string,
    signal: AbortSignal,
  ): Promise<ToolResult> {
    if (!(deps.bridge instanceof BridgeClient))
      return fail("bridge", deps.bridge.code, deps.bridge.message);
    try {
      return outcome(await deps.bridge.call(op, args, { signal }), summary);
    } catch (e) {
      return bridgeFailure(e);
    }
  }

  /** Evaluate the selected modules in a child process into the bridge's data bundle. */
  async function sources(
    input: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<
    | { ok: true; value: Extract<Evaluation, { ok: true }> }
    | { ok: false; result: ToolResult }
  > {
    const removed = REMOVED_INPUTS.filter((k) => k in input);
    if (removed.length > 0 || typeof input.workspace !== "string")
      return {
        ok: false,
        result: fail(
          "source",
          "source.textual-removed",
          "textual sources ('snapshot', 'entries', workspace {root, files}) are no longer supported; pass 'workspace' (a directory) with TypeScript 'sources' and/or 'model'",
        ),
      };
    const value = await evaluateSources(input as never, cwd, signal);
    return value.ok
      ? { ok: true, value }
      : {
          ok: false,
          result: fail(
            "source",
            value.code,
            value.message,
            value.details === undefined
              ? {}
              : {
                  diagnostics: [
                    {
                      severity: "error",
                      code: value.code,
                      message: value.message,
                      details: value.details,
                    },
                  ],
                },
          ),
        };
  }

  const abs = (p: string): string => (isAbsolute(p) ? p : resolve(cwd, p));

  // ---- status ---------------------------------------------------------------------------------
  server.registerTool(
    "status",
    {
      title: "Status and capabilities",
      description:
        "Server/reference version, bridge and editor connectivity, host/plugin versions, capabilities and deferred functionality. Works without the editor.",
      inputSchema: z.object({}),
      outputSchema: z.looseObject({
        server: z.looseObject({
          name: z.string(),
          version: z.string(),
          commit: z.string(),
        }),
        bridge: z.looseObject({ connected: z.boolean() }),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (_input, ctx) => {
      const bridge: Json = { connected: false, protocol: BRIDGE_PROTOCOL };
      let editor: unknown;
      if (deps.bridge instanceof BridgeClient) {
        try {
          const hello = await deps.bridge.open();
          bridge.connected = true;
          bridge.plugin = hello.plugin;
          bridge.compatibility = compatibility(
            { version: SERVER_VERSION, commit: BUILD.commit },
            hello.plugin,
          );
          bridge.host = hello.host;
          bridge.operations = hello.operations;
          editor = await deps.bridge.call(
            "status",
            {},
            {
              signal: ctx.mcpReq.signal,
              timeoutMs: 15_000,
            },
          );
        } catch (e) {
          const err = e as BridgeUnavailable;
          bridge.connected = false;
          bridge.error = {
            code: err.code ?? "bridge.error",
            message: err.message,
          };
        }
      } else {
        bridge.error = { code: deps.bridge.code, message: deps.bridge.message };
      }
      const structured: Json = {
        server: {
          name: SERVER_NAME,
          version: SERVER_VERSION,
          commit: BUILD.commit,
        },
        reference: {
          topics: TOPICS.map((t) => t.name),
          documentsSha256: REFERENCE_VERSION.documentsSha256,
        },
        bridge,
        ...(editor ? { editor } : {}),
        capabilities: {
          tools: TOOL_NAMES,
          bridgeOperations: OPERATIONS,
          preview: {
            modes: ["profile", "orientation"],
            format: "image/png (RGBA8, binary alpha, straight color)",
            colorOnly: true,
            orientationViews: ["front", "left", "back", "right"],
            orientationSamples:
              "profile mode renders every declared orientation sample; 'orientations' selects by name",
            animation:
              "profile mode with 'animate': one registered image/apng per view; preview output only",
          },
          production: {
            output:
              "individual color PNG (RGBA8 sRGB, binary alpha) and optional linear depth PNG (R high byte, G low byte) per authored partition, orientation sample, view and frame, plus manifest.json (schemaVersion 2)",
            destination:
              "a new directory under a plugin-permitted parent folder",
          },
        },
        deferred: [
          "atlas packing and engine-specific texture optimization (the consuming engine's import pipeline owns them)",
          "GIF output and animated production packages (animation is preview only: APNG)",
          "hidden or minimized editor operation (a visible window is expected)",
        ],
      };
      const hostInfo = bridge.host as { version?: string } | undefined;
      const pluginInfo = bridge.plugin as { version?: string } | undefined;
      const compat = bridge.compatibility as
        | { status: string; message: string }
        | undefined;
      const line = bridge.connected
        ? `connected to Blockbench ${hostInfo?.version ?? "?"}, plugin ${pluginInfo?.version ?? "?"}${compat && compat.status !== "matched" ? ` [${compat.status}: ${compat.message}]` : ""}`
        : `editor not connected (${(bridge.error as { code: string } | undefined)?.code ?? "unknown"}); reference tools work offline`;
      return {
        content: [
          text(`${SERVER_NAME} ${SERVER_VERSION} (${BUILD.commit}): ${line}`),
        ],
        structuredContent: structured,
      };
    },
  );

  // ---- get_reference --------------------------------------------------------------------------
  server.registerTool(
    "get_reference",
    {
      title: "Authoring reference and knowledge",
      description: `Without \`topic\`: the topic index. With \`topic\`: that reference text (${TOPICS.map((t) => t.name).join(", ")}). Version-matched to this server; available without the editor.`,
      inputSchema: z.object({
        topic: z
          .string()
          .optional()
          .describe("Topic name from the index; omit for the index"),
      }),
      outputSchema: z.looseObject({
        ok: z.boolean(),
        version: z.string(),
        topic: z.string().optional(),
        topics: z
          .array(
            z.looseObject({
              name: z.string(),
              title: z.string(),
              summary: z.string(),
            }),
          )
          .optional(),
        failure: failureSchema.optional(),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ topic }) => {
      const topics = TOPICS.map((t) => ({
        name: t.name,
        title: t.title,
        summary: t.summary,
      }));
      if (topic === undefined)
        return {
          content: [text(referenceIndex())],
          structuredContent: {
            ok: true,
            version: SERVER_VERSION,
            build: BUILD.commit,
            documentsSha256: REFERENCE_VERSION.documentsSha256,
            topics,
          },
        };
      const t = topicByName(topic);
      if (!t) {
        const message = `unknown topic '${topic}'; available: ${TOPICS.map((x) => x.name).join(", ")}`;
        return {
          content: [text(`reference/reference.unknown-topic: ${message}`)],
          structuredContent: {
            ok: false,
            version: SERVER_VERSION,
            failure: {
              phase: "reference",
              code: "reference.unknown-topic",
              message,
            },
          },
          isError: true,
        };
      }
      return {
        content: [text(t.text)],
        structuredContent: {
          ok: true,
          version: SERVER_VERSION,
          build: BUILD.commit,
          topic: t.name,
          title: t.title,
        },
      };
    },
  );

  // ---- resources ------------------------------------------------------------------------------
  server.registerResource(
    "reference-index",
    "asset-bench://reference/index",
    {
      title: "Reference index",
      description: "Topic index of the version-matched reference.",
      mimeType: "text/markdown",
    },
    async (uri) => ({
      contents: [
        { uri: uri.href, mimeType: "text/markdown", text: referenceIndex() },
      ],
    }),
  );
  for (const t of TOPICS)
    server.registerResource(
      `reference-${t.name}`,
      `asset-bench://reference/${t.name}`,
      { title: t.title, description: t.summary, mimeType: "text/markdown" },
      async (uri) => ({
        contents: [{ uri: uri.href, mimeType: "text/markdown", text: t.text }],
      }),
    );

  // ---- validate -------------------------------------------------------------------------------
  server.registerTool(
    "validate",
    {
      title: "Validate asset sources",
      description:
        "Compile sources with the same compiler `realize` uses; creates or changes nothing in the editor. Returns structured diagnostics (declaration, member, code) and the declarations that can be targeted (ids, kinds; production profiles list their views).",
      inputSchema: z.looseObject(sourceShape),
      outputSchema: z.looseObject({
        ...outcomeShape,
        declarations: z
          .array(
            z.looseObject({
              id: z.string(),
              kind: z.string(),
              name: z.string(),
            }),
          )
          .optional(),
        documents: z.array(z.string()).optional(),
        warnings: z.array(z.looseObject({})).optional(),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (input, ctx) => {
      const src = await sources(input, ctx.mcpReq.signal);
      if (!src.ok) return src.result;
      return withSourceWarnings(
        await viaBridge(
          "validate",
          { bundle: src.value.bundle },
          (r) => {
            const decls = (r.declarations as Json[]) ?? [];
            const warns = (r.warnings as Json[]) ?? [];
            return `valid: ${((r.documents as string[]) ?? []).length} document(s), ${decls.length} declaration(s)${warns.length ? `, ${warns.length} warning(s)\n${warns.map(fmtDiag).join("\n")}` : ""}\n${decls.map((d) => `  ${String(d.kind)} ${String(d.id)}`).join("\n")}`;
          },
          ctx.mcpReq.signal,
        ),
        src.value.sourceWarnings,
      );
    },
  );

  // ---- realize --------------------------------------------------------------------------------
  server.registerTool(
    "realize",
    {
      title: "Realize an asset or composition in Blockbench",
      description:
        "Compile and create a generated Blockbench Generic Model project for one target. A target that already owns a project needs replace:true. Returns the ownership `key`, counts, warnings (including unsatisfied IK/alignment) and motion status. A composition with clips or constraints is evaluated at time 0 (follow/plant constraints included); staticInspection:true keeps the old structure-only realization. An asset with target.animation is evaluated at target.time (default 0).",
      inputSchema: z.looseObject({
        ...sourceShape,
        target: z
          .object({
            kind: z.enum(["asset", "composition"]).default("asset"),
            id: z
              .string()
              .optional()
              .describe(
                "Qualified id (source#key) or a unique name; omit to realize the selected 'model'",
              ),
            pose: z
              .string()
              .optional()
              .describe("Named static pose (asset only)"),
            animation: z
              .string()
              .optional()
              .describe(
                "Animation to evaluate (asset only; qualified id or unique name; mutually exclusive with pose)",
              ),
            time: z
              .number()
              .min(0)
              .optional()
              .describe(
                "Seconds; asset+animation or composition with motion (default 0)",
              ),
          })
          .optional(),
        staticInspection: z.boolean().optional(),
        replace: z
          .boolean()
          .optional()
          .describe(
            "Explicit authorization to replace the project this target already generated",
          ),
        key: z
          .string()
          .optional()
          .describe("Ownership key (default <kind>:<qualified id>)"),
      }),
      outputSchema: z.looseObject({
        ...outcomeShape,
        summary: z.looseObject({ key: z.string() }).optional(),
        warnings: z.array(z.looseObject({})).optional(),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (input, ctx) => {
      const src = await sources(input, ctx.mcpReq.signal);
      if (!src.ok) return src.result;
      const kind = input.target?.kind ?? "asset";
      const id = input.target?.id ?? src.value.assetId;
      if (id === undefined)
        return fail(
          "source",
          "source.input",
          "give target.id, or select a 'model'",
        );
      // a scene carries every selected physical asset; the project takes only its target's
      const wire = src.value.authoring
        ? wireForTarget(
            src.value.authoring as AuthoringWire,
            src.value.bundle as Parameters<typeof wireForTarget>[1],
            { kind, id },
          )
        : null;
      return withSourceWarnings(
        await viaBridge(
          "realize",
          {
            bundle: src.value.bundle,
            ...(wire ? { authoring: wire } : {}),
            target: { ...input.target, kind, id },
            options: { staticInspection: input.staticInspection ?? false },
            replace: input.replace ?? false,
            ...(input.key ? { key: input.key } : {}),
          },
          (r) => {
            const s = r.summary as {
              key: string;
              counts: Record<string, number>;
            };
            const w = (r.warnings as Json[]) ?? [];
            return `realized key '${s.key}': ${JSON.stringify(s.counts)}${w.length ? `\nwarnings:\n${w.map((x) => `  ${String(x.code)}: ${String(x.message)}`).join("\n")}` : ""}`;
          },
          ctx.mcpReq.signal,
        ),
        src.value.sourceWarnings,
      );
    },
  );

  // ---- describe / list_projects ---------------------------------------------------------------
  server.registerTool(
    "describe",
    {
      title: "Describe a generated project",
      description:
        "Counts, native identities (source name to uuid), collections and textures of a generated project.",
      inputSchema: z.object({ key: z.string() }),
      outputSchema: z.looseObject({ ...outcomeShape }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ key }, ctx) =>
      viaBridge(
        "describe",
        { key },
        () => `described '${key}' (see structured content)`,
        ctx.mcpReq.signal,
      ),
  );

  server.registerTool(
    "list_projects",
    {
      title: "List open projects",
      description:
        "Every open Blockbench project; generated ones carry their ownership key, target and pose.",
      inputSchema: z.object({}),
      outputSchema: z.looseObject({
        ...outcomeShape,
        ownedKeys: z.array(z.string()).optional(),
        projects: z.array(z.looseObject({})).optional(),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (_input, ctx) => {
      if (!(deps.bridge instanceof BridgeClient))
        return fail("bridge", deps.bridge.code, deps.bridge.message);
      try {
        const r = (await deps.bridge.call(
          "list_projects",
          {},
          { signal: ctx.mcpReq.signal },
        )) as Json;
        const projects = (r.projects as Json[]) ?? [];
        return {
          content: [
            text(
              projects.length
                ? projects
                    .map(
                      (p) =>
                        `${p.selected ? "*" : " "} ${String(p.name)}${p.key ? ` [${String(p.key)}]` : ""}`,
                    )
                    .join("\n")
                : "no open projects",
            ),
          ],
          structuredContent: { ok: true, ...r },
        };
      } catch (e) {
        return bridgeFailure(e);
      }
    },
  );

  // ---- set_pose -------------------------------------------------------------------------------
  server.registerTool(
    "set_pose",
    {
      title: "Set a named static pose",
      description:
        "Re-evaluate a named static pose (or rest when `pose` is omitted/null) on a generated asset project, always from rest. Not an animation evaluator.",
      inputSchema: z.object({
        key: z.string(),
        pose: z.string().nullable().optional(),
      }),
      outputSchema: z.looseObject({
        ...outcomeShape,
        warnings: z.array(z.looseObject({})).optional(),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ key, pose }, ctx) =>
      viaBridge(
        "set_pose",
        { key, pose: pose ?? null },
        () => `'${key}' is now ${pose ? `posed '${pose}'` : "at rest"}`,
        ctx.mcpReq.signal,
      ),
  );

  // ---- evaluate / set_time ---------------------------------------------------------------------
  server.registerTool(
    "evaluate",
    {
      title: "Evaluate exact times of an animated project",
      description:
        "Nonmutating exact-time evaluation of a generated animated project (an asset realized with animation, or a composition with clips/constraints). Always evaluated from the definitions, so times may be given in any order and need no prior playback. Returns one scene sample per time: instance placement, root bone and anchor world positions with unit quaternions (x,y,z,w; composition space for compositions), clip clocks (phase, local time, iteration, holding), IK outcomes and constraint states. Optional events {from,to}: event occurrences in the closed interval in time/iteration/declaration order (metadata only; never executed). The editor's current time and selection are left unchanged.",
      inputSchema: z.object({
        key: z.string(),
        times: z.array(z.number().min(0)).min(1),
        events: z
          .object({ from: z.number().min(0), to: z.number().min(0) })
          .optional(),
        inspect: z
          .object({
            instances: z.array(z.string()).optional(),
            joints: z.union([z.literal("all"), z.array(z.string())]).optional(),
          })
          .optional()
          .describe(
            "Add the rig description (bones, rest frames, anchors, IK chains, part bindings) and each sample's selected joint world frames",
          ),
      }),
      outputSchema: z.looseObject({
        ...outcomeShape,
        samples: z.array(z.looseObject({})).optional(),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (input, ctx) =>
      viaBridge(
        "evaluate",
        input,
        (r) =>
          `evaluated '${input.key}' at ${input.times.length} time(s): ${input.times.join(", ")}${
            ((r.samples as Json[]) ?? []).some(
              (s) => ((s.warnings as Json[]) ?? []).length > 0,
            )
              ? " (with warnings)"
              : ""
          }`,
        ctx.mcpReq.signal,
      ),
  );

  server.registerTool(
    "set_time",
    {
      title: "Set the editor playhead of an animated project",
      description:
        "Move a generated animated project's editor model to an exact time (stops interactive playback). Mutates the editor state only, not any file. A failed evaluation restores the previous time.",
      inputSchema: z.object({ key: z.string(), time: z.number().min(0) }),
      outputSchema: z.looseObject({ ...outcomeShape }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ key, time }, ctx) =>
      viaBridge(
        "set_time",
        { key, time },
        () => `'${key}' is now at time ${time}`,
        ctx.mcpReq.signal,
      ),
  );

  // ---- save / open / release ------------------------------------------------------------------
  server.registerTool(
    "save",
    {
      title: "Save a generated project as .bbmodel",
      description:
        "Write the generated project with Blockbench's native codec to a caller-chosen .bbmodel path. Replacing an existing file needs overwrite:true. The file is a derived inspection artifact, not source.",
      inputSchema: z.object({
        key: z.string(),
        path: z.string(),
        overwrite: z.boolean().optional(),
      }),
      outputSchema: z.looseObject({ ...outcomeShape }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ key, path, overwrite }, ctx) => {
      try {
        // The editor writes the file; the server prepares the (caller-chosen) directory.
        await mkdir(dirname(abs(path)), { recursive: true });
      } catch (e) {
        return fail(
          "persistence",
          "persistence.directory-failed",
          (e as Error).message,
        );
      }
      return viaBridge(
        "save",
        { key, path: abs(path), overwrite: overwrite ?? false },
        (r) => `saved '${key}' to ${String(r.path ?? abs(path))}`,
        ctx.mcpReq.signal,
      );
    },
  );
  server.registerTool(
    "open",
    {
      title: "Open a .bbmodel for inspection",
      description:
        "Open an existing native project file as an ordinary editor project (not an owned/generated target, never source).",
      inputSchema: z.object({ path: z.string() }),
      outputSchema: z.looseObject({ ...outcomeShape }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ path }, ctx) =>
      viaBridge(
        "open",
        { path: abs(path) },
        () => `opened ${abs(path)}`,
        ctx.mcpReq.signal,
      ),
  );
  server.registerTool(
    "release",
    {
      title: "Release (close) a generated project",
      description:
        "Close a generated project this server's target owns. Never closes unrelated or opened projects.",
      inputSchema: z.object({ key: z.string() }),
      outputSchema: z.looseObject({ ...outcomeShape }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ key }, ctx) =>
      viaBridge(
        "release",
        { key },
        () => `released '${key}'`,
        ctx.mcpReq.signal,
      ),
  );

  // ---- preview --------------------------------------------------------------------------------
  server.registerTool(
    "preview",
    {
      title: "Visual preview (color PNG views and contact sheet)",
      description:
        "Deterministic offscreen color render of a generated project, returned as real PNG images plus metadata. mode 'orientation': standard front/left/back/right rest-pose sheet (pixelsPerUnit default 64, independent of profiles). mode 'profile' (default): every orientation sample of the resolved production profile times its views (all, or `orientations`/`views` subsets in declaration order) at the profile's scale, elevation and lighting; shows the project's current pose. All views share origin, scale and pixel lattice; `offset` is the image's top-left relative to the projected origin. Depth is never rendered. Optional outputDir writes PNGs (no overwrite unless overwrite:true).",
      inputSchema: z.object({
        key: z.string().describe("Ownership key from realize"),
        mode: z.enum(["profile", "orientation"]).optional(),
        profile: z
          .string()
          .optional()
          .describe(
            "Production declaration (qualified id or unique name); profile mode",
          ),
        views: z
          .array(z.string())
          .optional()
          .describe("View names; result keeps declaration order"),
        orientations: z
          .array(z.string())
          .optional()
          .describe(
            "Profile mode: orientation sample names (default all); result keeps declaration order",
          ),
        pixelsPerUnit: z
          .number()
          .positive()
          .optional()
          .describe("Orientation mode only (default 64)"),
        padding: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe("Transparent pixels added on every side"),
        time: z
          .number()
          .min(0)
          .optional()
          .describe(
            "Animated projects: render this exact time (seconds) without changing the editor's time",
          ),
        times: z
          .array(z.number().min(0))
          .min(1)
          .optional()
          .describe(
            "Animated projects: render these exact distinct times; the sheet has one row per time and orientation and one column per view",
          ),
        sheet: z
          .boolean()
          .optional()
          .describe(
            "Contact sheet (default: when more than one image would be shown)",
          ),
        sheetScale: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe(
            "Integer nearest-neighbor enlargement of the sheet (default 1)",
          ),
        includeViews: z
          .boolean()
          .optional()
          .describe("Return each view's own PNG (default true)"),
        animate: z
          .object({
            from: z.number().min(0).optional(),
            to: z.number().min(0).optional(),
            fps: z.number().positive().optional(),
            loop: z.boolean().optional(),
          })
          .optional()
          .describe(
            "Animated projects, profile mode: one registered animated PNG (APNG) per orientation sample and view of this interval instead of stills; a standalone looping clip loops by default",
          ),
        outputDir: z
          .string()
          .optional()
          .describe("Also write PNG files here (deterministic names)"),
        outputPrefix: z
          .string()
          .optional()
          .describe("File name prefix for written files"),
        overwrite: z
          .boolean()
          .optional()
          .describe("Allow replacing existing output files"),
      }),
      outputSchema: z.looseObject({
        ...outcomeShape,
        preview: z.looseObject({}).optional(),
        images: z.array(z.looseObject({ role: z.string() })).optional(),
        files: z.array(z.string()).optional(),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (input, ctx) => {
      const { outputDir, outputPrefix, overwrite, ...request } = input;
      if (outputPrefix !== undefined && /[\\/:*?"<>|]/.test(outputPrefix))
        return fail(
          "preview",
          "preview.bad-output",
          "outputPrefix must be a plain file name prefix",
        );
      const dir = outputDir ? abs(outputDir) : undefined;
      if (!(deps.bridge instanceof BridgeClient))
        return fail("bridge", deps.bridge.code, deps.bridge.message);
      let raw: Json;
      try {
        raw = (await deps.bridge.call("preview", request, {
          signal: ctx.mcpReq.signal,
        })) as Json;
      } catch (e) {
        return bridgeFailure(e);
      }
      if (raw.ok !== true) return outcome(raw, () => "");
      const data = (raw.preview ?? raw.data ?? raw) as Json & {
        views: (Json & {
          png?: string;
          name: string;
          index: number;
          timeIndex: number;
          time: number | null;
          orientation: string;
          orientationIndex: number;
        })[];
        sheet?: Json & { png: string };
        animations?: (Json & {
          apng: string;
          name: string;
          index: number;
          orientation: string;
          orientationIndex: number;
        })[];
        profile?: { orientations: unknown[] };
      };
      // names and labels carry the orientation only when the profile has more than one
      const many = (data.profile?.orientations.length ?? 1) > 1;
      const turn = (x: { orientation: string; orientationIndex: number }) =>
        many
          ? {
              orientationIndex: x.orientationIndex,
              orientation: x.orientation,
            }
          : {};
      const timed = (data.times as number[] | undefined) !== undefined;
      const images: {
        role: string;
        index?: number;
        name?: string;
        timeIndex?: number;
        time?: number | null;
        orientationIndex?: number;
        orientation?: string;
        data: string;
      }[] = [];
      if (data.sheet?.png) images.push({ role: "sheet", data: data.sheet.png });
      for (const a of data.animations ?? [])
        images.push({
          role: "animation",
          ...turn(a),
          index: a.index,
          name: a.name,
          data: a.apng,
        });
      for (const v of data.views)
        if (v.png)
          images.push({
            role: "view",
            ...turn(v),
            index: v.index,
            name: v.name,
            timeIndex: v.timeIndex,
            time: v.time,
            data: v.png,
          });
      // Optional artifacts: decide every destination first, never replace implicitly.
      const files: string[] = [];
      // A caller that cancelled meanwhile gets no files: the server writes them only for a live
      // request.
      if (dir && !ctx.mcpReq.signal.aborted) {
        const targets = images.map((im) => ({
          im,
          path: join(
            dir,
            `${outputPrefix ?? ""}${imageFileStem(im, timed)}.png`,
          ),
        }));
        const result = await writeOutputs(
          dir,
          targets.map((t) => ({ path: t.path, data: t.im.data })),
          overwrite === true,
        );
        if (!result.ok)
          return fail("preview", result.code, result.message, {
            written: result.written,
          });
        files.push(...result.files);
      }
      const meta: Json = JSON.parse(JSON.stringify(data));
      for (const v of (meta.views as Json[]) ?? []) {
        // Bytes travel as image content; metadata keeps the mapping instead of the payload.
        delete v.png;
        v.image = images.findIndex(
          (im) =>
            im.role === "view" &&
            im.index === v.index &&
            im.timeIndex === v.timeIndex &&
            (!many || im.orientationIndex === v.orientationIndex),
        );
      }
      for (const a of (meta.animations as Json[]) ?? []) {
        delete a.apng;
        a.image = images.findIndex(
          (im) =>
            im.role === "animation" &&
            im.index === a.index &&
            (!many || im.orientationIndex === a.orientationIndex),
        );
      }
      if (meta.sheet) {
        delete (meta.sheet as Json).png;
        (meta.sheet as Json).image = images.findIndex(
          (im) => im.role === "sheet",
        );
      }
      const warnings = (data.warnings as Json[]) ?? [];
      const lines = [
        `${String(data.mode)} preview of '${String(data.key)}'; color preview only.`,
        ...images.map(
          (im, i) =>
            `image ${i}: ${im.role === "sheet" ? "contact sheet" : `${im.role === "animation" ? "animation of " : ""}view ${im.index} '${im.name}'${im.orientation !== undefined ? ` orientation '${im.orientation}'` : ""}${im.time !== undefined && im.time !== null ? ` at time ${im.time}` : ""}`}`,
        ),
        ...(data.views as Json[]).map(
          (v) =>
            `view ${String(v.index)} ${String(v.name)}${many ? ` orientation ${String(v.orientation)}` : ""}${v.time !== null && v.time !== undefined ? ` t=${String(v.time)}` : ""}: ${String(v.width)}x${String(v.height)} px, offset (${((v.offset as number[]) ?? []).join(", ")})`,
        ),
        ...warnings.map(
          (w) => `warning ${String(w.code)}: ${String(w.message)}`,
        ),
        ...files.map((f) => `wrote ${f}`),
      ];
      return {
        content: [
          text(lines.join("\n")),
          ...images.map((im) => ({
            type: "image" as const,
            data: im.data,
            mimeType: "image/png",
          })),
        ],
        structuredContent: {
          ok: true,
          preview: meta,
          images: images.map((im) => ({
            role: im.role,
            ...(im.index !== undefined
              ? {
                  index: im.index,
                  name: im.name,
                  ...(im.orientation !== undefined
                    ? {
                        orientationIndex: im.orientationIndex,
                        orientation: im.orientation,
                      }
                    : {}),
                  ...(im.timeIndex !== undefined && timed
                    ? { timeIndex: im.timeIndex, time: im.time }
                    : {}),
                }
              : {}),
          })),
          ...(files.length ? { files } : {}),
        },
      };
    },
  );

  // ---- produce ------------------------------------------------------------------------------
  server.registerTool(
    "produce",
    {
      title: "Produce the engine-independent sprite package",
      description:
        "Publish the sprite package of a realized asset/pose/clip or composition under a production profile: every authored render partition (appearance layer direct parts and each named sublayer, per composition instance) in every profile orientation sample, view and frame as an individual lossless color PNG and, when the profile requests depth, a matching linear 16-bit-in-RGBA8 depth PNG (R high byte, G low byte; d = depthMin + q*(depthMax-depthMin)/65535, higher is nearer), plus a versioned manifest.json written last. outputDir must be a NEW directory (absolute, or relative to the server's working directory) under an existing parent folder the editor plugin is permitted to write in; existing paths are never replaced or merged. Animated targets are sampled from the authoritative evaluation at profile fps (loops omit the endpoint, nonloop adds the exact end as a zero-duration hold). The result is compact (manifest path and counts); no image data travels through MCP. A failure leaves no manifest and removes what the call created.",
      inputSchema: z.object({
        key: z.string().describe("Ownership key from realize"),
        profile: z
          .string()
          .describe(
            "Production declaration (qualified id or unique name) in the compiled workspace",
          ),
        outputDir: z
          .string()
          .describe(
            "New package directory; its parent must exist and be writable by the plugin",
          ),
      }),
      outputSchema: z.looseObject({
        ...outcomeShape,
        production: z.looseObject({}).optional(),
        warnings: z.array(z.looseObject({})).optional(),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ key, profile, outputDir }, ctx) =>
      viaBridge(
        "produce",
        { key, profile, outputDir: abs(outputDir) },
        (r) => {
          const p = r.production as Json;
          const c = p.counts as Json;
          return `produced '${key}' with ${String(p.profileId)}: ${String(c.sprites)} sprites (${String(c.colorFiles)} color, ${String(c.depthFiles)} depth, ${String(c.emptySprites)} empty) over ${String(c.frames)} frame(s) x ${String(c.orientations)} orientation(s) x ${String(c.directions)} direction(s) x ${String(c.layers)} layer(s); manifest ${String(p.manifestPath)}`;
        },
        ctx.mcpReq.signal,
      ),
  );

  return server;
}

/**
 * Deterministic file stem of one preview image: the sheet, or a view; animated previews carry
 * the time index (and the view index) so two times of one view never collide, and a profile with
 * several orientation samples adds the sample's index and name.
 */
export function imageFileStem(
  im: {
    role: string;
    index?: number;
    name?: string;
    timeIndex?: number;
    orientationIndex?: number;
    orientation?: string;
  },
  timed: boolean,
): string {
  if (im.role === "sheet") return "sheet";
  const turn =
    im.orientation === undefined
      ? ""
      : `orientation-${im.orientationIndex}-${im.orientation}-`;
  if (im.role === "animation")
    return `animation-${turn}view-${im.index}-${im.name}`;
  return timed
    ? `time-${im.timeIndex}-${turn}view-${im.index}-${im.name}`
    : `${turn}view-${im.index}-${im.name}`;
}

/** Build dependencies from the process environment (the stdio entry point). */
export function depsFromEnv(
  env: Record<string, string | undefined> = process.env,
): ServerDeps {
  const ep = endpointFromEnv(env);
  if (!ep.ok) return { bridge: { code: ep.code, message: ep.message } };
  return { bridge: new BridgeClient(ep.endpoint) };
}
