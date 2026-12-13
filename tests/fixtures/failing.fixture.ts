// Deliberately failing test used ONLY by scripts/prove-unit-failure.ts.
// Not named *.test.ts, so `bun test` never discovers it implicitly.
import { expect, test } from "bun:test";

test("intentional failure", () => {
  expect(1 + 1).toBe(3);
});
