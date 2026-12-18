// Pure topic extraction over the authoritative documents. The server embeds the documents it was
// built with and slices them here; there is no second copy to maintain.

export interface Documents {
  readonly api: string;
  readonly animation?: string;
  readonly semantics: string;
  readonly production: string;
  readonly models: string;
  readonly modeling: string;
  readonly review: string;
  readonly example: string;
  readonly guide: string;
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

/** Area slices: sections of the API reference plus the matching semantics. */
const AREAS = {
  geometry: {
    api: ["Materials and slots", "Geometry"],
    semantics: ["2. Units and transforms", "3. Geometry"],
  },
  rigging: {
    api: ["Rigging"],
    semantics: ["4. Rigs, appearances and assets"],
  },
  appearance: {
    api: ["Materials and slots", "Appearance and assets"],
    semantics: ["4. Rigs, appearances and assets"],
  },
  motion: { api: ["Motion"], semantics: ["5. Poses and animation"] },
  composition: { api: ["Composition"], semantics: ["6. Composition"] },
} as const;

const PRODUCTION_SECTIONS = [
  "Ownership",
  "Profile and views",
  "Sampling and output",
  "Projection and registration",
  "Lighting",
  "Depth contract",
];

const TOPIC_SUMMARIES: Record<string, { title: string; summary: string }> = {
  guide: {
    title: "Authoring guide",
    summary:
      "The agent loop, source selection, orientation, profile and preview conventions. Start here.",
  },
  api: {
    title: "TypeScript API",
    summary: "Every declaration and helper of ai-sprite-asset-bench/author.",
  },
  geometry: {
    title: "Geometry and materials",
    summary: "Materials, slots, voxel geometry, maps and operations; units.",
  },
  rigging: {
    title: "Rigs",
    summary: "Rig contracts, concrete rigs, anchors and IK chains.",
  },
  appearance: {
    title: "Appearance and assets",
    summary: "Parts, layers, render partitions, surface effects and assets.",
  },
  motion: {
    title: "Poses and animation",
    summary:
      "Poses, tracks, oriented IK, retargeting and evaluation semantics.",
  },
  animation: {
    title: "Animation authoring guidance",
    summary:
      "Motion design, locomotion, interactions and executable reference examples.",
  },
  composition: {
    title: "Composition",
    summary: "Instances, alignment, follow and plant constraints.",
  },
  production: {
    title: "Production profiles",
    summary:
      "Profile declaration plus the projection, lighting and depth contract that preview and the produce tool follow.",
  },
  models: {
    title: "Physical models and the library",
    summary:
      "Physical model composition, the command-line pipeline and the reusable library.",
  },
  modeling: {
    title: "Modeling guidance",
    summary: "Habits that keep asset sources legible, editable and reusable.",
  },
  review: {
    title: "Review guidance",
    summary: "How to check an asset's source and rendered result.",
  },
  example: {
    title: "Worked example",
    summary: "A complete multi-module articulated character with every source.",
  },
  semantics: {
    title: "Complete domain semantics",
    summary:
      "The whole domain semantics document (large; prefer the slice topics).",
  },
  "production-contract": {
    title: "Complete sprite production contract",
    summary:
      "The whole sprite production contract (partitions, projection, registration, lighting, sampling, depth, package and manifest; atlas packing is the engine's).",
  },
};

export function buildTopics(docs: Documents): Topic[] {
  const api = sections(docs.api);
  const sem = sections(docs.semantics);
  const prod = sections(docs.production);
  const topics: Topic[] = [];
  const add = (name: string, text: string): void => {
    const meta = TOPIC_SUMMARIES[name] as { title: string; summary: string };
    topics.push({ name, ...meta, text });
  };
  const pick = (from: Map<string, string>, titles: readonly string[]) =>
    titles.map((t) => from.get(t)).filter((x): x is string => Boolean(x));
  add("guide", normalize(docs.guide).trim());
  add("api", normalize(docs.api).trim());
  for (const [name, area] of Object.entries(AREAS))
    add(
      name,
      [
        `# ${TOPIC_SUMMARIES[name]?.title}`,
        ...pick(api, area.api),
        ...pick(sem, area.semantics),
      ].join("\n\n"),
    );
  add(
    "production",
    [
      `# ${TOPIC_SUMMARIES.production?.title}`,
      ...pick(api, ["Production"]),
      ...pick(prod, PRODUCTION_SECTIONS),
    ].join("\n\n"),
  );
  add("models", normalize(docs.models).trim());
  add("modeling", normalize(docs.modeling).trim());
  if (docs.animation !== undefined)
    add("animation", normalize(docs.animation).trim());
  add("review", normalize(docs.review).trim());
  add("example", normalize(docs.example).trim());
  add("semantics", normalize(docs.semantics).trim());
  add("production-contract", normalize(docs.production).trim());
  return topics;
}
