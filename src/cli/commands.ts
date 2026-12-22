// Command definitions: the one source of help text and of the options `produce` and `preview`
// accept.

export interface OptionDef {
  /** Flag name without `--`. */
  readonly name: string;
  /** Value placeholder; absent for switches. */
  readonly value?: string;
  readonly text: string;
}

export interface CommandDef {
  readonly name: string;
  readonly group: string;
  readonly summary: string;
  readonly usage: readonly string[];
  readonly options: readonly OptionDef[];
  readonly notes?: readonly string[];
  readonly examples: readonly string[];
}

const opt = (name: string, text: string, value?: string): OptionDef => ({
  name,
  text,
  ...(value ? { value } : {}),
});

const LIBRARY = opt(
  "library",
  "reusable library root (default: the bench checkout's library/)",
  "<dir>",
);

/** Options choosing a library model or a source model (no `--source`). */
const MODEL_OPTIONS: readonly OptionDef[] = [
  opt("use", "a reusable library id", "<id>"),
  opt(
    "spec",
    "model, configurable model, configured use or physical asset",
    "<source.ts#export>",
  ),
  opt("param", "configuration value; repeatable", "name=value"),
  opt("variant", "configuration variant", "<v>"),
  opt("name", "asset name of the selection", "<n>"),
  opt("ppu", "pixels per unit of the generated production profile", "<n>"),
  opt(
    "workspace",
    "bounds the production's own sources (default: the --spec file's directory, else the current directory)",
    "<dir>",
  ),
  opt(
    "profile-source",
    "source-owned declarations such as production profiles; repeatable, inside the workspace",
    "<source.ts[#export]>",
  ),
  LIBRARY,
];

/** Options choosing a target of source modules. */
const SOURCE_OPTIONS: readonly OptionDef[] = [
  opt(
    "source",
    "trusted source module; repeatable, inside the workspace",
    "<source.ts[#export]>",
  ),
  opt("asset", "a physical asset of the sources", "<key>"),
  opt("composition", "a composition of the sources", "<name>"),
  opt("animation", "clip to evaluate (asset targets)", "<name>"),
  opt("pose", "static pose (asset targets)", "<name>"),
];

const SELECTION = [...MODEL_OPTIONS, ...SOURCE_OPTIONS];

const BRIDGE_NOTE =
  "Uses an editor bridge you started (AI_SPRITE_BRIDGE_PORT / AI_SPRITE_BRIDGE_TOKEN, loopback only). Never starts an editor.";
const MANAGED_NOTE =
  "With a source selection the command builds this checkout's plugin, starts its own isolated Blockbench (BLOCKBENCH_EXE or the per-user install), and verifies its shutdown before reporting success. AI_SPRITE_BRIDGE_* is ignored. Sources are trusted code evaluated by Bun.";

const PREVIEW_OPTIONS: readonly OptionDef[] = [
  opt("out", "output file (.png, or .apng with --animate)", "<file>"),
  opt(
    "mode",
    "orientation or profile (default: profile with --animate/--time/--times, else orientation)",
    "<mode>",
  ),
  opt("profile", "production profile (profile mode)", "<id>"),
  opt("views", "subset of the views", "a,b"),
  opt("time", "exact time of an animated target, in seconds", "<s>"),
  opt("times", "several exact times: one sheet row each", "t,..."),
  opt("animate", "one registered APNG per view: <name>.<view>.apng"),
  opt("from", "APNG interval start (with --animate)", "<s>"),
  opt("to", "APNG interval end (with --animate)", "<s>"),
  opt("fps", "APNG frame rate (with --animate)", "<n>"),
  opt("loop", "true or false (with --animate)", "<bool>"),
  opt("sheet", "also request a contact sheet"),
  opt("no-views", "sheet only"),
  opt("overwrite", "replace existing output files"),
];

const PRODUCE_OPTIONS: readonly OptionDef[] = [
  opt(
    "out",
    "NEW package directory; its parent must already exist",
    "<directory>",
  ),
  opt(
    "profile",
    "production profile (default for an authored asset: <asset name>_production)",
    "<id>",
  ),
];

export const COMMANDS: readonly CommandDef[] = [
  {
    name: "vocabulary",
    group: "Discovery (pure, no editor needed)",
    summary: "list the library's controlled vocabulary",
    usage: ["vocabulary <categories|roles|facets|effects|kinds>"],
    options: [
      opt("filter", "substring filter", "<text>"),
      opt("facet", "list one facet's values (with 'facets')", "<id>"),
      LIBRARY,
    ],
    examples: ["vocabulary categories --filter architecture"],
  },
  {
    name: "discover",
    group: "Discovery (pure, no editor needed)",
    summary: "search the reusable library",
    usage: ["discover [filters]"],
    options: [
      opt("kind", "reusable kind; repeatable", "<k>"),
      opt("category", "category id", "<id>"),
      opt("material", "material id", "<id>"),
      opt("provides", "provided region role", "<role>"),
      opt("text", "substring of id or summary", "<t>"),
      opt(
        "prop",
        "property predicate (op eq|ne|gte|lte|gt|lt)",
        "key:op:value",
      ),
      opt("facet", "hard facet filter, all values", "id=v1,v2"),
      opt("facet-any", "hard facet filter, any value", "id=v1,v2"),
      opt(
        "prefer",
        "soft preference (matched/unspecified/mismatched)",
        "id=v1,v2",
      ),
      LIBRARY,
    ],
    examples: ["discover --kind construction --provides opening_volume"],
  },
  {
    name: "describe",
    group: "Discovery (pure, no editor needed)",
    summary:
      "manifest, record, dependencies and resolved defaults of a reusable",
    usage: ["describe <id>"],
    options: [LIBRARY],
    examples: ["describe model.window.frame"],
  },
  {
    name: "compatible",
    group: "Discovery (pure, no editor needed)",
    summary: "check a reusable against requirements",
    usage: ["compatible <id> <requirements>"],
    options: [
      opt("param", "configuration value; repeatable", "name=value"),
      opt("fits", "fits within a box in cm", "W,H,D"),
      opt("any-orientation", "allow any orientation with --fits"),
      opt("region", "required region role; repeatable", "role[:count]"),
      opt("prop", "property predicate; repeatable", "key:op:value"),
      LIBRARY,
    ],
    notes: ["Give at least one of --fits, --region or --prop."],
    examples: ["compatible model.window.frame --fits 300,200,20"],
  },
  {
    name: "resolve",
    group: "Resolution (pure)",
    summary: "resolve a model or source target and summarize it",
    usage: [
      "resolve --use <id>",
      "resolve --spec <source.ts#export>",
      "resolve --source <source.ts> (--asset <key> | --composition <name>)",
    ],
    options: [
      ...SELECTION,
      opt("detail", "include every piece"),
      opt(
        "bundle-out",
        "write the data-only declaration bundle",
        "<file.json>",
      ),
    ],
    examples: ["resolve --use model.window.frame --param width_cm=240"],
  },
  {
    name: "inspect",
    group: "Resolution (pure)",
    summary: "selected interfaces (frames, regions) and their projection",
    usage: ["inspect <model or source selection> [--component path ...]"],
    options: [
      ...SELECTION,
      opt("component", "component path; repeatable", "<path>"),
      opt("region", "region reference; repeatable", "<ref>"),
      opt("profile", "project the selection through this profile", "<id>"),
      opt("project", "asset-frame point in cm to pixels and depth", "x,y,z"),
      opt(
        "bundle-out",
        "write the data-only declaration bundle",
        "<file.json>",
      ),
    ],
    examples: ["inspect --use model.window.frame --project 0,0,0"],
  },
  {
    name: "catalog",
    group: "Catalog",
    summary: "generate, check or format the tracked library catalog",
    usage: ["catalog <generate|check|format>"],
    options: [LIBRARY],
    examples: ["catalog check"],
  },
  {
    name: "produce",
    group: "Production and preview",
    summary: "write the sprite package of a selection (or of a bridged key)",
    usage: [
      "produce <model or source selection> --out <new directory>",
      "produce --key <k> --profile <id> --out <new directory>",
    ],
    options: [
      ...PRODUCE_OPTIONS,
      ...SELECTION,
      opt("key", "project of an explicitly bridged editor", "<k>"),
    ],
    notes: [
      "Existing destinations are never replaced or merged; manifest.json is written last.",
      MANAGED_NOTE,
      `With --key: ${BRIDGE_NOTE}`,
    ],
    examples: [
      "produce --use model.window.frame --param width_cm=240 --out .tmp/window",
    ],
  },
  {
    name: "preview",
    group: "Production and preview",
    summary: "static PNG or animated APNG preview",
    usage: [
      "preview <model or source selection> --out <file.png>",
      "preview <selection> --animate --profile <id> --out <name.apng>",
      "preview --key <k> --out <file.png>",
    ],
    options: [
      ...PREVIEW_OPTIONS,
      ...SELECTION,
      opt(
        "static-inspection",
        "realize a composition without evaluating motion",
      ),
      opt("key", "project of an explicitly bridged editor", "<k>"),
    ],
    notes: [
      "With a source selection existing files are refused unless --overwrite is given.",
      MANAGED_NOTE,
      `With --key: ${BRIDGE_NOTE} Still PNGs replace existing files; APNGs need --overwrite.`,
    ],
    examples: [
      "preview --use model.container.drink_can --mode profile --out .tmp/can.png",
      "preview --source productions/motion_reference/humanoid.ts --asset worker --animation humanoid_walk --profile motion_review --animate --views side --out .tmp/walk.apng",
    ],
  },
  {
    name: "batch",
    group: "Production and preview",
    summary: "ordered production jobs sharing one owned editor",
    usage: ["batch --file <jobs.json>"],
    options: [opt("file", "JSON job file", "<jobs.json>")],
    notes: [
      'The file is {"jobs":[{"id":"unique","args":[...source-based produce arguments, without the command name]}]}.',
      "Paths in args are relative to the current directory. Jobs run one at a time; the first failure stops the batch, earlier packages stay. Every job needs --out with an existing parent; destinations must be new and must not overlap.",
      "Result: {schema_version:1, ok, jobs:[{id, status: done|failed|not_started, result?, error?}], error?, cleanup?}.",
      MANAGED_NOTE,
    ],
    examples: ["batch --file .tmp/jobs.json"],
  },
  {
    name: "realize",
    group: "Bridged editor session (needs AI_SPRITE_BRIDGE_PORT / _TOKEN)",
    summary: "create a generated project in your editor",
    usage: ["realize <model or source selection> --key <k>"],
    options: [
      ...SELECTION,
      opt("key", "ownership key", "<k>"),
      opt("replace", "replace the project this key already owns"),
      opt("time", "time of an animated target, in seconds", "<s>"),
      opt("static-inspection", "structure only, no motion evaluation"),
    ],
    notes: [BRIDGE_NOTE],
    examples: ["realize --use model.window.frame --key window"],
  },
  {
    name: "evaluate",
    group: "Bridged editor session (needs AI_SPRITE_BRIDGE_PORT / _TOKEN)",
    summary: "exact-time scene samples of an animated project",
    usage: ["evaluate --key <k> --times t,..."],
    options: [
      opt("key", "ownership key", "<k>"),
      opt("times", "exact times in seconds", "t,..."),
      opt("instances", "instances to inspect", "a,b"),
      opt("joints", "joints to inspect", "all|a,b"),
      opt("events", "event occurrences in an interval", "from,to"),
      opt("out", "write the result to a new file", "<file.json>"),
    ],
    notes: [BRIDGE_NOTE],
    examples: ["evaluate --key scene --times 0,0.5"],
  },
  {
    name: "release",
    group: "Bridged editor session (needs AI_SPRITE_BRIDGE_PORT / _TOKEN)",
    summary: "close a generated project",
    usage: ["release --key <k>"],
    options: [opt("key", "ownership key", "<k>")],
    notes: [BRIDGE_NOTE],
    examples: ["release --key window"],
  },
  {
    name: "reference",
    group: "Help",
    summary: "authoring reference topics from this checkout's documents",
    usage: ["reference [<topic>] [--format json|markdown]"],
    options: [opt("format", "json (default) or markdown", "<format>")],
    notes: ["Without a topic, lists every topic. Works offline."],
    examples: ["reference", "reference animation --format markdown"],
  },
  {
    name: "help",
    group: "Help",
    summary: "list commands, or explain one",
    usage: ["help [<command>]", "<command> --help"],
    options: [],
    examples: ["help produce"],
  },
];

export const commandByName = (name: string): CommandDef | undefined =>
  COMMANDS.find((c) => c.name === name);

/** Flag names of a command definition. */
export const flagsOf = (name: string): ReadonlySet<string> =>
  new Set(commandByName(name)?.options.map((o) => o.name) ?? []);

const RUN = "bun run asset --";

export function overview(): string {
  const lines = [`${RUN} <command> [options]`];
  let group = "";
  for (const c of COMMANDS) {
    if (c.group !== group) {
      group = c.group;
      lines.push("", group);
    }
    lines.push(`  ${c.name.padEnd(11)} ${c.summary}`);
  }
  lines.push(
    "",
    `'${RUN} help <command>' explains one command; '${RUN} reference' lists the authoring reference topics.`,
    "Exit status 0 = ok, 1 = failure, 2 = usage. Results are one JSON document.",
  );
  return lines.join("\n");
}

export function commandHelp(c: CommandDef): string {
  const lines = [`${c.name}: ${c.summary}`, "", "Usage"];
  for (const u of c.usage) lines.push(`  ${RUN} ${u}`);
  if (c.options.length) {
    lines.push("", "Options");
    for (const o of c.options)
      lines.push(
        `  --${o.name}${o.value ? ` ${o.value}` : ""}`,
        `      ${o.text}`,
      );
  }
  if (c.notes) {
    lines.push("", "Notes");
    for (const n of c.notes) lines.push(`  ${n}`);
  }
  lines.push("", "Examples");
  for (const e of c.examples) lines.push(`  ${RUN} ${e}`);
  return lines.join("\n");
}
