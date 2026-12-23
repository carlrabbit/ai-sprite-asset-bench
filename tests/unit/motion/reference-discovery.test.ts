import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  sections,
  topicByName,
  topicText,
} from "../../../src/cli/reference-topics";

const read = (path: string): string => readFileSync(path, "utf8");
const text = (name: string, from = read): string => {
  const topic = topicByName(name);
  if (!topic) throw new Error(`no topic ${name}`);
  return topicText(topic, from);
};

test("animation guidance is independently retrievable without expanding motion", () => {
  const animation = read("docs/ANIMATION.md").replace(/\r\n/g, "\n").trim();
  expect(text("animation")).toBe(animation);
  expect(text("motion")).not.toContain(animation);
  expect(text("motion")).toContain(
    sections(read("docs/API.md")).get("Motion") as string,
  );
});
