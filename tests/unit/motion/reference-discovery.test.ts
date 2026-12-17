import { expect, test } from "bun:test";
import { buildTopics } from "../../../src/mcp/reference-topics";

test("animation guidance is independently retrievable without expanding motion", () => {
  const docs = {
    api: "## Motion\nMotion API",
    semantics: "## 5. Poses and animation\nMotion semantics",
    production: "",
    models: "",
    modeling: "",
    review: "",
    example: "",
    guide: "",
  };
  const before = buildTopics(docs).find((t) => t.name === "motion");
  const animation = "# Animation authoring\nDesign guidance";
  const topics = buildTopics({ ...docs, animation });
  expect(topics.find((t) => t.name === "motion")).toEqual(before);
  expect(topics.find((t) => t.name === "animation")?.text).toBe(animation);
});
