// Command definitions: the one source of help text and of the options `produce`, `preview` and
// `evaluate` accept.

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
    "source module whose production profiles to add (nothing else of it is selected); repeatable, inside the workspace",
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

/** Options choosing a particle target of one `--source` module. */
const PARTICLE_OPTIONS: readonly OptionDef[] = [
  opt(
    "particle",
    "a particle visual exported by the one --source module",
    "<export>",
  ),
  opt(
    "effect",
    "a particle effect exported by the one --source module",
    "<export>",
  ),
];
const PARTICLE_PROFILE = opt(
  "profile",
  "production profile; for particles a profile export of the source or module.ts#export (omit when the source exports exactly one)",
  "<id>",
);
const PARTICLE_NOTE =
  "Particle targets (--source <module.ts> with --particle or --effect) take no model, asset, composition, motion or scale options.";

const SELECTION = [...MODEL_OPTIONS, ...SOURCE_OPTIONS];

const MANAGED_NOTE =
  "The command builds this checkout's plugin, starts its own isolated Blockbench (BLOCKBENCH_EXE or the per-user install), and verifies its shutdown before reporting success. It never attaches to an editor you started. Sources are trusted code evaluated by Bun.";

const PREVIEW_OPTIONS: readonly OptionDef[] = [
  opt("out", "output file (.png, or .apng with --animate)", "<file>"),
  opt(
    "mode",
    "orientation or profile (default: profile with --animate/--time/--times, else orientation)",
    "<mode>",
  ),
  opt("profile", "production profile (profile mode)", "<id>"),
  opt("views", "subset of the views", "a,b"),
  opt(
    "orientations",
    "subset of the profile's orientation samples (profile mode)",
    "a,b",
  ),
  opt("time", "exact time of an animated target, in seconds", "<s>"),
  opt("times", "several exact times: one sheet row each", "t,..."),
  opt(
    "animate",
    "one registered APNG per view: <name>.<view>.apng, or <name>.<orientation>.<view>.apng when the profile has several orientations",
  ),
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
  opt(
    "animate",
    "particle effects: bake the complete effect as registered particle-only PNG frames instead of its resource package",
  ),
  opt("from", "baked interval start (with --animate; default 0)", "<s>"),
  opt(
    "to",
    "baked interval end (with --animate; default: the effect's end)",
    "<s>",
  ),
  opt(
    "fps",
    "baked frame rate (with --animate; default: the profile's)",
    "<n>",
  ),
  opt("loop", "repeat on playback: true or false (with --animate)", "<bool>"),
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
      "resolve --source <source.ts> (--particle <export> | --effect <export>) [--profile <id>]",
    ],
    options: [
      ...SELECTION,
      ...PARTICLE_OPTIONS,
      PARTICLE_PROFILE,
      opt("detail", "include every piece"),
      opt(
        "bundle-out",
        "write the data-only declaration bundle",
        "<file.json>",
      ),
    ],
    notes: [PARTICLE_NOTE],
    examples: [
      "resolve --use model.window.frame --param width_cm=240",
      "resolve --source productions/particle_reference/smoke.ts --effect smoke --profile review",
    ],
  },
  {
    name: "inspect",
    group: "Resolution (pure)",
    summary: "selected interfaces (frames, regions) and their projection",
    usage: ["inspect <model or source selection> [--component path ...]"],
    options: [
      ...SELECTION,
      ...PARTICLE_OPTIONS,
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
    summary: "write the sprite package of a selection",
    usage: [
      "produce <model or source selection> --out <new directory>",
      "produce --source <source.ts> --effect <export> --animate --out <new directory>",
    ],
    options: [...PRODUCE_OPTIONS, ...SELECTION, ...PARTICLE_OPTIONS],
    notes: [
      "Existing destinations are never replaced or merged; manifest.json is written last.",
      "The production profile selects the outputs. channels: color, depth (with depthRange) and identity (visible component per pixel, needs color; R/G/B are the high/middle/low byte of the manifest component id, 0 is background).",
      "spatial.times lists explicit sample seconds (else the visual frame times, or fps sampling). spatial.maps lists binary union maps: {name, space: ground|sprite, cellSize (meters, ground only), select: [{instance?, component?} or {instance?, region?}]}; a component selects its subtree, a region is 'id' or 'component/path:id'.",
      "A profile without views and channels produces only spatial outputs; for a static target without IK this runs without an editor.",
      "A particle visual or effect writes a particle package: color-only sprites, manifest.json and, for an effect, effect.json. --profile names a particle profile.",
      "With --animate an effect is baked instead: frames/*.png (straight-alpha RGBA, particles only, hidden by the effect's context) for every profile orientation and view on one canvas each, and a self-contained manifest.json (kind baked_particle_effect). An endless effect needs --to; --loop repeats playback and does not make the simulation seamless.",
      PARTICLE_NOTE,
      MANAGED_NOTE,
    ],
    examples: [
      "produce --use model.window.frame --param width_cm=240 --out .tmp/window",
      "produce --source productions/particle_reference/smoke.ts --effect smoke --profile review --out .tmp/smoke",
      "produce --source productions/particle_reference/valve.ts --effect steam --profile closeup --animate --out .tmp/steam",
    ],
  },
  {
    name: "preview",
    group: "Production and preview",
    summary: "static PNG or animated APNG preview",
    usage: [
      "preview <model or source selection> --out <file.png>",
      "preview <selection> --animate --profile <id> --out <name.apng>",
    ],
    options: [
      ...PREVIEW_OPTIONS,
      ...SELECTION,
      ...PARTICLE_OPTIONS,
      opt(
        "static-inspection",
        "realize a composition without evaluating motion",
      ),
    ],
    notes: [
      "Existing files are refused unless --overwrite is given.",
      "Particle targets: one --time (default 0) or one --animate interval (default 0 to the effect's end; an endless effect needs --to), with --views and --orientations; a visual has no time. No --times or --sheet.",
      PARTICLE_NOTE,
      MANAGED_NOTE,
    ],
    examples: [
      "preview --use model.container.drink_can --mode profile --out .tmp/can.png",
      "preview --source productions/motion_reference/humanoid.ts --asset worker --animation humanoid_walk --profile motion_review --animate --views side --out .tmp/walk.apng",
    ],
  },
  {
    name: "evaluate",
    group: "Production and preview",
    summary: "exact-time scene samples of an animated target",
    usage: [
      "evaluate <model or source selection> --times t,... [--out <file.json>]",
    ],
    options: [
      opt("times", "exact times in seconds, in the order to report", "t,..."),
      opt("instances", "instances to inspect", "a,b"),
      opt("joints", "joints to inspect", "all|a,b"),
      opt("events", "event occurrences in a closed interval", "from,to"),
      opt("out", "write the result to a NEW file", "<file.json>"),
      ...SELECTION,
      ...PARTICLE_OPTIONS,
      PARTICLE_PROFILE,
    ],
    notes: [
      "A particle effect (--effect) takes --times and --out only; it reports the living particles at each time, in order, repeats included.",
      "The target must be animated: an asset with --animation, or a composition with motion.",
      "Without --out the result is {ok, evaluation}; with it, the file holds the evaluation and stdout names the file.",
      MANAGED_NOTE,
    ],
    examples: [
      "evaluate --source productions/motion_reference/humanoid.ts --asset worker --animation humanoid_walk --times 0,0.5,0 --joints all",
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
    name: "projection",
    group: "Resolution (pure)",
    summary:
      "find or check scales and elevations that keep placement steps on whole pixels",
    usage: [
      "projection search --ppu <n> --ppu-deviation <n> --elevation <deg> --elevation-deviation <deg> --azimuth <deg> --step <m> [--step-vertical <m>]",
      "projection validate --ppu <n> --elevation <deg> --azimuth <deg> --step <m> [--step-vertical <m>]",
    ],
    options: [
      opt("ppu", "pixels per metre (search: the desired value)", "<n>"),
      opt(
        "elevation",
        "camera elevation in degrees (search: desired)",
        "<deg>",
      ),
      opt("azimuth", "camera azimuth in degrees (search: desired)", "<deg>"),
      opt("step", "horizontal placement interval of X and Z, metres", "<m>"),
      opt("step-x", "interval along X, overriding --step", "<m>"),
      opt("step-z", "interval along Z, overriding --step", "<m>"),
      opt("step-vertical", "interval along Y; omit when not required", "<m>"),
      opt(
        "ppu-deviation",
        "search: largest |scale - desired|; 0 fixes it",
        "<n>",
      ),
      opt(
        "elevation-deviation",
        "search: largest deviation; 0 fixes it",
        "<deg>",
      ),
      opt(
        "azimuth-deviation",
        "search: largest deviation (default 0: fixed)",
        "<deg>",
      ),
      opt(
        "limit",
        "search: candidates returned (default 20, 0 = all); the total is always reported",
        "<n>",
      ),
      opt(
        "tolerance",
        "largest residual in pixels (default 1e-9, at most 1e-6)",
        "<px>",
      ),
    ],
    notes: [
      "Compatibility means sprite origins land on whole pixels. It does not promise seam free rasterization; see docs/PROJECTION.md.",
      "search.status is found, none (established: nothing exists) or inconclusive (nothing found, not ruled out). search.complete is true only with every parameter fixed.",
      "Errors exit with status 2: code usage for invalid input, unsupported for requests doubles cannot decide.",
    ],
    examples: [
      "projection search --ppu 32 --ppu-deviation 4 --elevation 35 --elevation-deviation 6 --azimuth 315 --step 0.5 --step-vertical 0.5",
      "projection validate --ppu 31.112698372208094 --elevation 39.52119635864218 --azimuth 315 --step 0.5 --step-vertical 0.5",
    ],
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
