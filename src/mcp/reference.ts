// The reference knowledge the server ships: the authoritative documents embedded at build time
// (text imports), their topic index and the version/provenance of this distribution.

import api from "../../docs/API.md" with { type: "text" };
import animation from "../../docs/ANIMATION.md" with { type: "text" };
import guide from "../../docs/AUTHORING.md" with { type: "text" };
import example from "../../docs/examples/articulated-character.md" with {
  type: "text",
};
import modeling from "../../docs/MODELING.md" with { type: "text" };
import models from "../../docs/PHYSICAL-AUTHORING.md" with { type: "text" };
import review from "../../docs/REVIEW.md" with { type: "text" };
import semantics from "../../docs/specs/dsl-semantics.md" with { type: "text" };
import production from "../../docs/specs/sprite-production.md" with {
  type: "text",
};
import { PRODUCT_COMMIT, PRODUCT_VERSION } from "../bridge/version";
import { buildTopics, type Documents, type Topic } from "./reference-topics";

export const SERVER_NAME = "ai-sprite-asset-bench";
export const SERVER_VERSION: string = PRODUCT_VERSION;
/** Version of the reference set; changes whenever any embedded document changes. */
export const BUILD: { commit: string } = { commit: PRODUCT_COMMIT };

export const DOCUMENTS: Documents = {
  api,
  animation,
  semantics,
  production,
  models,
  modeling,
  review,
  example,
  guide,
};

const sha256 = (s: string): string =>
  new Bun.CryptoHasher("sha256").update(s).digest("hex");

export const SOURCES: readonly {
  topic: string;
  path: string;
  sha256: string;
}[] = [
  { topic: "guide", path: "docs/AUTHORING.md", text: guide },
  { topic: "api", path: "docs/API.md", text: api },
  { topic: "animation", path: "docs/ANIMATION.md", text: animation },
  { topic: "semantics", path: "docs/specs/dsl-semantics.md", text: semantics },
  {
    topic: "production-contract",
    path: "docs/specs/sprite-production.md",
    text: production,
  },
  { topic: "models", path: "docs/PHYSICAL-AUTHORING.md", text: models },
  { topic: "modeling", path: "docs/MODELING.md", text: modeling },
  { topic: "review", path: "docs/REVIEW.md", text: review },
  {
    topic: "example",
    path: "docs/examples/articulated-character.md",
    text: example,
  },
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
