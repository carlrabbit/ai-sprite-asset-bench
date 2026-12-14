// MCP server definition: tools, resources and instructions over the official TypeScript SDK
// (@modelcontextprotocol/server). Protocol, negotiation, discovery, schemas and result content are
// the SDK's; compilation, native realization and rendering happen in the editor plugin and are
// reached through the typed bridge client. Domain failures are tool results (`isError` with a
// structured `failure`); malformed input is an SDK protocol error; bridge/editor problems are
// results with phase `bridge`.

import { mkdir, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { BRIDGE_PROTOCOL, OPERATIONS } from "../bridge/protocol";
import { BridgeClient, BridgeUnavailable, endpointFromEnv } from "./client";
import {
  BUILD,
  REFERENCE_VERSION,
  referenceIndex,
  SERVER_NAME,
  SERVER_VERSION,
  TOPICS,
  topicByName,
} from "./reference";
import {
  normalizeDocumentName,
  readWorkspace,
  WorkspaceError,
} from "./workspace";

export const TOOL_NAMES = [
  "status",
  "get_reference",
  "validate",
  "realize",
  "describe",
  "list_projects",
  "set_pose",
  "save",
  "open",
  "release",
  "preview",
] as const;

const INSTRUCTIONS = `AI Sprite Asset Bench: author voxel DSL sources with your own file tools, then validate, realize and preview them in Blockbench.
Loop: get_reference (topic 'guide' first; slices geometry, rigging, appearance, motion, composition, production; full 'example') -> write .voxel files -> validate (workspace {root, files} + entries, or an inline snapshot) -> realize (target asset/composition; result 'key') -> preview (mode 'orientation' for the standard front/left/back/right rest-pose sheet, or profile '<production>' for a profile's views) -> refine sources and realize again with replace.
Conventions: +Z is forward, +X is the anatomical left; imports and entries are explicit file lists (no discovery); .bbmodel files are derived artifacts, never source. Put the production profile's document in entries when it is a separate file.
Preview is a deterministic offscreen color render of the realized native model (orthographic, common origin/scale, transparent PNG). A profile that requests depth still yields color only. Motion is never evaluated: compositions with clips or constraints need staticInspection.
Failures: tool results with isError carry failure {phase, code, message, diagnostics?}. Phase 'bridge' means the editor is not connected (start Blockbench with the plugin and its bridge); get_reference and status work offline.`;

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
  snapshot: z
    .record(z.string(), z.string())
    .optional()
    .describe(
      "In-memory sources: logical document path -> text. Use this OR workspace.",
    ),
  workspace: z
    .object({
      root: z
        .string()
        .describe(
          "Workspace directory (absolute recommended; relative resolves against the server's working directory)",
        ),
      files: z
        .array(z.string())
        .min(1)
        .describe(
          "Source files relative to root, listed explicitly (entries and every file they import, plus a separate profile file if used)",
        ),
    })
    .optional()
    .describe(
      "Explicit workspace files read by the server; logical names are the normalized relative paths.",
    ),
  entries: z
    .array(z.string())
    .min(1)
    .describe(
      "Entry documents (logical paths) compiled together with their explicit imports",
    ),
};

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
  const span = d.span as
    | { document: string; line: number; column: number }
    | null
    | undefined;
  const at = span ? `${span.document}:${span.line}:${span.column} ` : "";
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

interface SourceInput {
  snapshot?: Record<string, string> | undefined;
  workspace?: { root: string; files: string[] } | undefined;
  entries: string[];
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
    timeoutMs?: number,
  ): Promise<ToolResult> {
    if (!(deps.bridge instanceof BridgeClient))
      return fail("bridge", deps.bridge.code, deps.bridge.message);
    try {
      return outcome(await deps.bridge.call(op, args, timeoutMs), summary);
    } catch (e) {
      return bridgeFailure(e);
    }
  }

  /** Resolve snapshot or workspace into the bridge's snapshot + entries. */
  async function sources(
    input: SourceInput,
  ): Promise<
    | { ok: true; snapshot: Record<string, string>; entries: string[] }
    | { ok: false; result: ToolResult }
  > {
    if ((input.snapshot === undefined) === (input.workspace === undefined))
      return {
        ok: false,
        result: fail(
          "source",
          "source.input",
          "provide exactly one of 'snapshot' (inline sources) or 'workspace' ({root, files})",
        ),
      };
    let entries: string[];
    try {
      entries = input.entries.map(normalizeDocumentName);
    } catch (e) {
      return {
        ok: false,
        result: fail(
          "source",
          (e as WorkspaceError).code ?? "source.entries",
          (e as Error).message,
        ),
      };
    }
    if (input.workspace) {
      try {
        const ws = await readWorkspace(input.workspace, cwd);
        return { ok: true, snapshot: ws.snapshot, entries };
      } catch (e) {
        if (e instanceof WorkspaceError)
          return { ok: false, result: fail("source", e.code, e.message) };
        throw e;
      }
    }
    const snapshot: Record<string, string> = {};
    try {
      for (const [k, v] of Object.entries(
        input.snapshot as Record<string, string>,
      )) {
        const name = normalizeDocumentName(k);
        if (name in snapshot)
          return {
            ok: false,
            result: fail(
              "source",
              "workspace.duplicate",
              `snapshot documents '${k}' and another name the same document '${name}'`,
            ),
          };
        snapshot[name] = v;
      }
    } catch (e) {
      return {
        ok: false,
        result: fail(
          "source",
          (e as WorkspaceError).code ?? "source.snapshot",
          (e as Error).message,
        ),
      };
    }
    return { ok: true, snapshot, entries };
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
    async () => {
      const bridge: Json = { connected: false, protocol: BRIDGE_PROTOCOL };
      let editor: unknown;
      if (deps.bridge instanceof BridgeClient) {
        try {
          const hello = await deps.bridge.open();
          bridge.connected = true;
          bridge.plugin = hello.plugin;
          bridge.host = hello.host;
          bridge.operations = hello.operations;
          editor = await deps.bridge.call("status", {}, 15_000);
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
          },
        },
        deferred: [
          "animation playback or sampling (static pose/inspection only)",
          "depth output, layer separation, atlas and manifest production",
          "hidden or minimized editor operation (a visible window is expected)",
        ],
      };
      const hostInfo = bridge.host as { version?: string } | undefined;
      const pluginInfo = bridge.plugin as { version?: string } | undefined;
      const line = bridge.connected
        ? `connected to Blockbench ${hostInfo?.version ?? "?"}, plugin ${pluginInfo?.version ?? "?"}`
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
      title: "DSL reference and authoring knowledge",
      description:
        "Without `topic`: the topic index. With `topic`: that reference text (guide, geometry, rigging, appearance, motion, composition, production, example, grammar, semantics, production-contract, compiler). Version-matched to this server; available without the editor.",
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
      title: "Validate DSL sources",
      description:
        "Compile sources with the same compiler `realize` uses; creates or changes nothing in the editor. Returns structured diagnostics (document, line, column, code) and the declarations that can be targeted (ids, kinds; production profiles list their views).",
      inputSchema: z.object(sourceShape),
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
    async (input) => {
      const src = await sources(input);
      if (!src.ok) return src.result;
      return viaBridge(
        "validate",
        { snapshot: src.snapshot, entries: src.entries },
        (r) => {
          const decls = (r.declarations as Json[]) ?? [];
          const warns = (r.warnings as Json[]) ?? [];
          return `valid: ${((r.documents as string[]) ?? []).length} document(s), ${decls.length} declaration(s)${warns.length ? `, ${warns.length} warning(s)\n${warns.map(fmtDiag).join("\n")}` : ""}\n${decls.map((d) => `  ${String(d.kind)} ${String(d.id)}`).join("\n")}`;
        },
      );
    },
  );

  // ---- realize --------------------------------------------------------------------------------
  server.registerTool(
    "realize",
    {
      title: "Realize an asset or composition in Blockbench",
      description:
        "Compile and create a generated Blockbench Generic Model project for one target. A target that already owns a project needs replace:true. Returns the ownership `key`, counts, warnings (including unsatisfied IK/alignment) and motion status. Compositions with clips or constraints need staticInspection:true (motion is never evaluated).",
      inputSchema: z.object({
        ...sourceShape,
        target: z.object({
          kind: z.enum(["asset", "composition"]),
          id: z.string().describe("Qualified id (doc#name) or a unique name"),
          pose: z
            .string()
            .optional()
            .describe("Named static pose (asset only)"),
        }),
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
    async (input) => {
      const src = await sources(input);
      if (!src.ok) return src.result;
      return viaBridge(
        "realize",
        {
          snapshot: src.snapshot,
          entries: src.entries,
          target: input.target,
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
    async ({ key }) =>
      viaBridge(
        "describe",
        { key },
        () => `described '${key}' (see structured content)`,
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
    async () => {
      if (!(deps.bridge instanceof BridgeClient))
        return fail("bridge", deps.bridge.code, deps.bridge.message);
      try {
        const r = (await deps.bridge.call("list_projects", {})) as Json;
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
    async ({ key, pose }) =>
      viaBridge(
        "set_pose",
        { key, pose: pose ?? null },
        () => `'${key}' is now ${pose ? `posed '${pose}'` : "at rest"}`,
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
    async ({ key, path, overwrite }) => {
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
    async ({ path }) =>
      viaBridge("open", { path: abs(path) }, () => `opened ${abs(path)}`),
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
    async ({ key }) => viaBridge("release", { key }, () => `released '${key}'`),
  );

  // ---- preview --------------------------------------------------------------------------------
  server.registerTool(
    "preview",
    {
      title: "Visual preview (color PNG views and contact sheet)",
      description:
        "Deterministic offscreen color render of a generated project, returned as real PNG images plus metadata. mode 'orientation': standard front/left/back/right rest-pose sheet (pixelsPerUnit default 64, independent of profiles). mode 'profile' (default): the resolved production profile's views (all, or a `views` subset in declaration order) at the profile's scale, elevation and lighting; shows the project's current pose. All views share origin, scale and pixel lattice; `offset` is the image's top-left relative to the projected origin. Depth is never rendered. Optional outputDir writes PNGs (no overwrite unless overwrite:true).",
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
        sheet: z
          .boolean()
          .optional()
          .describe("Contact sheet (default: when more than one view)"),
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
    async (input) => {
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
        raw = (await deps.bridge.call("preview", request)) as Json;
      } catch (e) {
        return bridgeFailure(e);
      }
      if (raw.ok !== true) return outcome(raw, () => "");
      const data = (raw.preview ?? raw.data ?? raw) as Json & {
        views: (Json & { png?: string; name: string; index: number })[];
        sheet?: Json & { png: string };
      };
      const images: {
        role: string;
        index?: number;
        name?: string;
        data: string;
      }[] = [];
      if (data.sheet?.png) images.push({ role: "sheet", data: data.sheet.png });
      for (const v of data.views)
        if (v.png)
          images.push({
            role: "view",
            index: v.index,
            name: v.name,
            data: v.png,
          });
      // Optional artifacts: decide every destination first, never replace implicitly.
      const files: string[] = [];
      if (dir) {
        const targets = images.map((im) => ({
          im,
          path: join(
            dir,
            `${outputPrefix ?? ""}${im.role === "sheet" ? "sheet" : `view-${im.index}-${im.name}`}.png`,
          ),
        }));
        if (!overwrite) {
          for (const t of targets) {
            const exists = await stat(t.path).then(
              () => true,
              () => false,
            );
            if (exists)
              return fail(
                "preview",
                "preview.output-exists",
                `'${t.path}' exists; pass overwrite:true to replace it (nothing was written)`,
              );
          }
        }
        try {
          for (const t of targets) {
            await mkdir(dirname(t.path), { recursive: true });
            await writeFile(t.path, Buffer.from(t.im.data, "base64"));
            files.push(t.path);
          }
        } catch (e) {
          return fail(
            "preview",
            "preview.output-failed",
            `could not write preview files: ${(e as Error).message}`,
          );
        }
      }
      const meta: Json = JSON.parse(JSON.stringify(data));
      for (const v of (meta.views as Json[]) ?? []) {
        // Bytes travel as image content; metadata keeps the mapping instead of the payload.
        delete v.png;
        v.image = images.findIndex(
          (im) => im.role === "view" && im.index === v.index,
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
            `image ${i}: ${im.role === "sheet" ? "contact sheet" : `view ${im.index} '${im.name}'`}`,
        ),
        ...(data.views as Json[]).map(
          (v) =>
            `view ${String(v.index)} ${String(v.name)}: ${String(v.width)}x${String(v.height)} px, offset (${((v.offset as number[]) ?? []).join(", ")})`,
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
              ? { index: im.index, name: im.name }
              : {}),
          })),
          ...(files.length ? { files } : {}),
        },
      };
    },
  );

  return server;
}

/** Build dependencies from the process environment (the stdio entry point). */
export function depsFromEnv(
  env: Record<string, string | undefined> = process.env,
): ServerDeps {
  const ep = endpointFromEnv(env);
  if (!ep.ok) return { bridge: { code: ep.code, message: ep.message } };
  return { bridge: new BridgeClient(ep.endpoint) };
}
