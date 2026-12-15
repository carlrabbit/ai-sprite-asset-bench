// Pure topic extraction over the authoritative documents. The server embeds the documents it was
// built with and slices them here; there is no second grammar to maintain.

export interface Documents {
  readonly grammar: string;
  readonly semantics: string;
  readonly production: string;
  readonly example: string;
  readonly guide: string;
  readonly compiler: string;
}

export interface Topic {
  readonly name: string;
  readonly title: string;
  readonly summary: string;
  readonly text: string;
}

const normalize = (s: string): string => s.replace(/\r\n/g, "\n");

/** Markdown `##` sections keyed by their heading text. */
export function sections(md: string): Map<string, string> {
  const out = new Map<string, string>();
  const lines = normalize(md).split("\n");
  let title: string | null = null;
  let buf: string[] = [];
  const flush = (): void => {
    if (title !== null) out.set(title, buf.join("\n").trim());
  };
  for (const line of lines) {
    const m = /^## (.+)$/.exec(line);
    if (m) {
      flush();
      title = m[1] as string;
      buf = [line];
    } else if (title !== null) buf.push(line);
  }
  flush();
  return out;
}

/** The EBNF rules of the grammar document, in order, keyed by rule name. */
export function ebnfRules(grammar: string): Map<string, string> {
  const m = /```ebnf\n([\s\S]*?)```/.exec(normalize(grammar));
  const rules = new Map<string, string>();
  if (!m) return rules;
  let name: string | null = null;
  let buf: string[] = [];
  for (const line of (m[1] as string).split("\n")) {
    const start = /^([A-Za-z]\w*)\s*=/.exec(line);
    if (start) {
      if (name) rules.set(name, buf.join("\n"));
      name = start[1] as string;
      buf = [line];
    } else if (name && line.trim() !== "") buf.push(line);
  }
  if (name) rules.set(name, buf.join("\n"));
  return rules;
}

/** Bullets of "Declaration cardinality and defaults" whose text starts with one of `prefixes`. */
export function cardinality(
  grammar: string,
  prefixes: readonly string[],
): string[] {
  const sec =
    sections(grammar).get("Declaration cardinality and defaults") ?? "";
  return sec
    .split("\n")
    .filter((l) => prefixes.some((p) => l.startsWith(`- ${p}`)));
}

const GRAMMAR_RULES: Record<string, readonly string[]> = {
  common: [
    "document",
    "import",
    "declaration",
    "ref",
    "anchorRef",
    "integerRange",
    "timeRange",
    "vec",
    "bool",
    "axis",
    "space",
    "interp",
  ],
  geometry: [
    "material",
    "palette",
    "paletteEntry",
    "geometry",
    "geomField",
    "parameters",
    "parameter",
    "param",
    "ival",
    "nval",
    "mval",
    "ivec",
    "gvec",
    "region",
    "inlinePalette",
    "localEntry",
    "geometryUse",
    "binding",
    "operation",
    "slices",
    "slice",
  ],
  rigging: ["contract", "contractItem", "rig", "rigItem", "transform"],
  appearance: [
    "appearance",
    "appearanceItem",
    "layer",
    "layerItem",
    "sublayer",
    "part",
    "asset",
    "bounds",
  ],
  motion: [
    "pose",
    "poseItem",
    "animation",
    "animationItem",
    "vectorTrack",
    "targetTrack",
    "key",
  ],
  composition: ["composition", "compositionField", "instance", "constraint"],
  production: [
    "production",
    "productionField",
    "views",
    "view",
    "lightingSpace",
    "channel",
  ],
};
const CARDINALITY: Record<string, readonly string[]> = {
  geometry: ["Concrete geometry", "Template"],
  rigging: ["Contract"],
  appearance: ["Appearance"],
  motion: ["Pose"],
  composition: ["Composition"],
  production: ["Production"],
};
const SEMANTIC_SECTIONS: Record<string, readonly string[]> = {
  geometry: ["3. Geometry"],
  rigging: ["4. Rigs, appearances and assets", "2. Units and transforms"],
  appearance: ["4. Rigs, appearances and assets"],
  motion: ["5. Poses and animation"],
  composition: ["6. Composition"],
};
const PRODUCTION_SECTIONS = [
  "Output and compatibility",
  "Shared production profiles and views",
  "Projection and registration",
  "Lighting reference space",
  "Orientation preview",
  "Sampling and root motion",
  "Color and depth",
  "Sprite package and metadata",
];

export const TOPIC_SUMMARIES: Record<
  string,
  { title: string; summary: string }
> = {
  guide: {
    title: "Agent authoring guide",
    summary:
      "The authoring loop, source/import rules, orientation and preview conventions, limits and tool conventions. Start here.",
  },
  geometry: {
    title: "Geometry and materials",
    summary:
      "Materials, palettes, voxel geometry operations, slices, templates: grammar rules, cardinality and semantics.",
  },
  rigging: {
    title: "Rig contracts and rigs",
    summary:
      "Bones, anchors, IK chains; units, transforms and Euler convention.",
  },
  appearance: {
    title: "Appearances, layers and assets",
    summary: "Layers, priorities, sublayers, parts, variants, assets, bounds.",
  },
  motion: {
    title: "Poses and animation",
    summary:
      "Static poses, IK targets, animations and events; clips and constraints are evaluated at exact times (evaluate, set_time, preview times).",
  },
  composition: {
    title: "Compositions",
    summary:
      "Instances, placement, alignment by anchor, follow/plant constraints.",
  },
  production: {
    title: "Production profiles and orientation",
    summary:
      "Profile grammar plus the camera, scale, view, lighting, sampling, depth and sprite-package (manifest) contract that preview and the produce tool follow.",
  },
  example: {
    title: "Worked example",
    summary:
      "A complete multi-file articulated character with every document in full.",
  },
  grammar: {
    title: "Complete grammar",
    summary: "The whole DSL grammar document (large; prefer the slice topics).",
  },
  semantics: {
    title: "Complete semantics",
    summary:
      "The whole DSL semantics document (large; prefer the slice topics).",
  },
  "production-contract": {
    title: "Complete sprite production contract",
    summary:
      "The whole sprite production contract (partitions, projection, registration, lighting, sampling, depth, package and manifest; atlas packing is the engine's).",
  },
  compiler: {
    title: "Compiler and diagnostics",
    summary:
      "Compiler entry, snapshot/import rules, declaration ids and diagnostic structure.",
  },
};

export function buildTopics(docs: Documents): Topic[] {
  const rules = ebnfRules(docs.grammar);
  const sem = sections(docs.semantics);
  const prod = sections(docs.production);
  const topics: Topic[] = [];
  const add = (name: string, text: string): void => {
    const meta = TOPIC_SUMMARIES[name] as { title: string; summary: string };
    topics.push({ name, ...meta, text });
  };
  add("guide", normalize(docs.guide).trim());
  const slice = (name: keyof typeof GRAMMAR_RULES): string => {
    const own = GRAMMAR_RULES[name] ?? [];
    const ebnf = [...own, ...(name === "geometry" ? [] : [])]
      .map((r) => rules.get(r))
      .filter((x): x is string => Boolean(x))
      .join("\n");
    const card = cardinality(docs.grammar, CARDINALITY[name] ?? []).join("\n");
    const semText = (SEMANTIC_SECTIONS[name] ?? [])
      .map((s) => sem.get(s))
      .filter((x): x is string => Boolean(x))
      .join("\n\n");
    const parts = [
      `# ${(TOPIC_SUMMARIES[name] as { title: string }).title}`,
      "## Grammar (EBNF; shared helper rules at the end of this topic)",
      `\`\`\`ebnf\n${ebnf}\n\`\`\``,
    ];
    if (card) parts.push("## Cardinality and defaults", card);
    if (semText) parts.push("## Semantics", semText);
    return parts.join("\n\n");
  };
  for (const name of [
    "geometry",
    "rigging",
    "appearance",
    "motion",
    "composition",
  ] as const) {
    const common = (GRAMMAR_RULES.common ?? [])
      .map((r) => rules.get(r))
      .filter((x): x is string => Boolean(x))
      .join("\n");
    add(
      name,
      `${slice(name)}\n\n## Shared helper rules\n\n\`\`\`ebnf\n${common}\n\`\`\``,
    );
  }
  const prodSem = PRODUCTION_SECTIONS.map((s) => prod.get(s))
    .filter((x): x is string => Boolean(x))
    .join("\n\n");
  add("production", `${slice("production")}\n\n## Contract\n\n${prodSem}`);
  add("example", normalize(docs.example).trim());
  add("grammar", normalize(docs.grammar).trim());
  add("semantics", normalize(docs.semantics).trim());
  add("production-contract", normalize(docs.production).trim());
  add("compiler", normalize(docs.compiler).trim());
  return topics;
}
