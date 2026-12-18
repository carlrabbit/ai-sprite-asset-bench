import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { SOURCES } from "../../src/mcp/reference";

// The distribution copies the reference documents next to the server that embeds them. A
// document that the server serves must also be in that folder.
test("the distribution copies every embedded reference document", () => {
  const script = readFileSync("scripts/build-dist.ts", "utf8");
  for (const s of SOURCES) expect(script).toContain(`"${s.path}"`);
});
