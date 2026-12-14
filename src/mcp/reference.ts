// The reference knowledge the server ships: the authoritative documents embedded at build time
// (text imports), their topic index and the version/provenance of this distribution.

import guide from "../../docs/AUTHORING.md" with { type: "text" };
import compiler from "../../docs/DSL.md" with { type: "text" };
import example from "../../docs/examples/articulated-character.md" with {
  type: "text",
};
import grammar from "../../docs/specs/dsl-grammar.md" with { type: "text" };
import semantics from "../../docs/specs/dsl-semantics.md" with { type: "text" };
import production from "../../docs/specs/sprite-production.md" with {
  type: "text",
};
import pkg from "../../package.json" with { type: "json" };
import { buildTopics, type Documents, type Topic } from "./reference-topics";

declare const __BUILD_INFO__: { commit: string } | undefined;

export const SERVER_NAME = "ai-sprite-asset-bench";
export const SERVER_VERSION: string = (pkg as { version: string }).version;
/** Version of the reference set; changes whenever any embedded document changes. */
export const BUILD: { commit: string } =
  typeof __BUILD_INFO__ !== "undefined" && __BUILD_INFO__
    ? __BUILD_INFO__
    : { commit: "development" };

export const DOCUMENTS: Documents = {
  grammar,
  semantics,
  production,
  example,
  guide,
  compiler,
};

const sha256 = (s: string): string =>
  new Bun.CryptoHasher("sha256").update(s).digest("hex");

export const SOURCES: readonly {
  topic: string;
  path: string;
  sha256: string;
}[] = [
  { topic: "guide", path: "docs/AUTHORING.md", text: guide },
  { topic: "grammar", path: "docs/specs/dsl-grammar.md", text: grammar },
  { topic: "semantics", path: "docs/specs/dsl-semantics.md", text: semantics },
  {
    topic: "production-contract",
    path: "docs/specs/sprite-production.md",
    text: production,
  },
  {
    topic: "example",
    path: "docs/examples/articulated-character.md",
    text: example,
  },
  { topic: "compiler", path: "docs/DSL.md", text: compiler },
].map(({ topic, path, text }) => ({ topic, path, sha256: sha256(text) }));

export const TOPICS: readonly Topic[] = buildTopics(DOCUMENTS);
export const topicByName = (name: string): Topic | undefined =>
  TOPICS.find((t) => t.name === name);

export const REFERENCE_VERSION = {
  server: SERVER_NAME,
  version: SERVER_VERSION,
  commit: BUILD.commit,
  documentsSha256: sha256(
    SOURCES.map((s) => `${s.path}:${s.sha256}`).join("\n"),
  ),
  sources: SOURCES,
};

export function referenceIndex(): string {
  const lines = [
    `# AI Sprite Asset Bench reference (version ${SERVER_VERSION}, build ${BUILD.commit})`,
    "",
    "Retrieve a topic with the `get_reference` tool (`topic`) or the resource `asset-bench://reference/<topic>`.",
    "",
    "| Topic | Contents |",
    "|---|---|",
    ...TOPICS.map((t) => `| ${t.name} | ${t.summary} |`),
    "",
    `Documents digest (sha256): ${REFERENCE_VERSION.documentsSha256}`,
  ];
  return lines.join("\n");
}
