// The reference topics: named slices of the checkout's authoritative documents. Documents are read
// when a topic is asked for; there is no second copy to maintain. A missing document or selected
// heading is an error, never a silently shorter text.

export class ReferenceTopicError extends Error {
  constructor(
    readonly code: "reference.missing-document" | "reference.missing-section",
    message: string,
  ) {
    super(message);
  }
}

/** A document, whole or reduced to some of its `##` sections. */
export interface TopicSource {
  readonly path: string;
  readonly sections?: readonly string[];
}

export interface TopicDef {
  readonly name: string;
  readonly title: string;
  readonly summary: string;
  readonly sources: readonly TopicSource[];
}

const API = "docs/API.md";
const SEMANTICS = "docs/specs/dsl-semantics.md";
const PRODUCTION = "docs/specs/sprite-production.md";

const whole = (path: string): TopicSource[] => [{ path }];
const area = (
  api: readonly string[],
  semantics: readonly string[],
): TopicSource[] => [
  { path: API, sections: api },
  { path: SEMANTICS, sections: semantics },
];

export const TOPICS: readonly TopicDef[] = [
  {
    name: "guide",
    title: "Authoring guide",
    summary:
      "The agent loop, source selection, orientation, profile and preview conventions. Start here.",
    sources: whole("docs/AUTHORING.md"),
  },
  {
    name: "api",
    title: "TypeScript API",
    summary: "Every declaration and helper of ai-sprite-asset-bench/author.",
    sources: whole(API),
  },
  {
    name: "geometry",
    title: "Geometry and materials",
    summary: "Materials, slots, voxel geometry, maps and operations; units.",
    sources: area(
      ["Materials and slots", "Geometry"],
      ["2. Units and transforms", "3. Geometry"],
    ),
  },
  {
    name: "rigging",
    title: "Rigs",
    summary: "Rig contracts, concrete rigs, anchors and IK chains.",
    sources: area(["Rigging"], ["4. Rigs, appearances and assets"]),
  },
  {
    name: "appearance",
    title: "Appearance and assets",
    summary: "Parts, layers, render partitions, surface effects and assets.",
    sources: area(
      ["Materials and slots", "Appearance and assets"],
      ["4. Rigs, appearances and assets"],
    ),
  },
  {
    name: "motion",
    title: "Poses and animation",
    summary:
      "Poses, tracks, oriented IK, retargeting and evaluation semantics.",
    sources: area(["Motion"], ["5. Poses and animation"]),
  },
  {
    name: "animation",
    title: "Animation authoring guidance",
    summary:
      "Motion design, locomotion, interactions and executable reference examples.",
    sources: whole("docs/ANIMATION.md"),
  },
  {
    name: "particles",
    title: "Voxel particles and effects",
    summary:
      "Visual-only particle authoring, evaluation, preview and publication.",
    sources: whole("docs/PARTICLES.md"),
  },
  {
    name: "composition",
    title: "Composition",
    summary: "Instances, alignment, follow and plant constraints.",
    sources: area(["Composition"], ["6. Composition"]),
  },
  {
    name: "production",
    title: "Production profiles",
    summary:
      "Profile declaration plus the projection, lighting and depth contract that preview and produce follow.",
    sources: [
      { path: API, sections: ["Production"] },
      {
        path: PRODUCTION,
        sections: [
          "Output and compatibility",
          "Shared production profiles and views",
          "Projection and registration",
          "Lighting reference space",
          "Sampling and root motion",
          "Color and depth",
        ],
      },
    ],
  },
  {
    name: "models",
    title: "Physical models and the library",
    summary:
      "Physical model composition, the command-line pipeline and the reusable library.",
    sources: whole("docs/PHYSICAL-AUTHORING.md"),
  },
  {
    name: "modeling",
    title: "Modeling guidance",
    summary: "Habits that keep asset sources legible, editable and reusable.",
    sources: whole("docs/MODELING.md"),
  },
  {
    name: "review",
    title: "Review guidance",
    summary: "How to check an asset's source and rendered result.",
    sources: whole("docs/REVIEW.md"),
  },
  {
    name: "example",
    title: "Worked example",
    summary: "A complete multi-module articulated character with every source.",
    sources: whole("docs/examples/articulated-character.md"),
  },
  {
    name: "semantics",
    title: "Complete domain semantics",
    summary:
      "The whole domain semantics document (large; prefer the slice topics).",
    sources: whole(SEMANTICS),
  },
  {
    name: "production-contract",
    title: "Complete sprite production contract",
    summary:
      "The whole sprite production contract (partitions, projection, registration, lighting, sampling, depth, package and manifest).",
    sources: whole(PRODUCTION),
  },
];

export const topicByName = (name: string): TopicDef | undefined =>
  TOPICS.find((t) => t.name === name);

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

/** The topic's Markdown, from documents returned by `read` (null: the document is absent). */
export function topicText(
  topic: TopicDef,
  read: (path: string) => string | null,
): string {
  const parts: string[] = [];
  let sliced = false;
  for (const source of topic.sources) {
    const text = read(source.path);
    if (text === null || text.trim() === "")
      throw new ReferenceTopicError(
        "reference.missing-document",
        `topic '${topic.name}' needs '${source.path}', which is missing or empty in the bench checkout`,
      );
    if (!source.sections) {
      parts.push(normalize(text).trim());
      continue;
    }
    sliced = true;
    const found = sections(text);
    for (const heading of source.sections) {
      const body = found.get(heading);
      if (body === undefined)
        throw new ReferenceTopicError(
          "reference.missing-section",
          `topic '${topic.name}' needs the section '## ${heading}' of '${source.path}'; update src/cli/reference-topics.ts to the document's current headings`,
        );
      parts.push(body);
    }
  }
  return (sliced ? [`# ${topic.title}`, ...parts] : parts).join("\n\n");
}
