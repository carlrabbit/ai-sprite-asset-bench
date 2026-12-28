// M0028 publication recovery on temporary directories: an interrupted replacement and its retries
// must never lose the last verified copy. The mounted demonstration is `publish.ts demo`.

import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { registerAuthorModule } from "../../src/author/load";

let publish: typeof import("../../productions/landscape/publish");

beforeAll(async () => {
  registerAuthorModule();
  publish = await import("../../productions/landscape/publish");
});

const ID = "ground_earth_a";
let root: string;
let games: string;
let recovery: string;
let destination: string;
let keep: string;

function staged(version: string): string {
  const dir = join(root, version);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "manifest.json"),
    JSON.stringify({ sourceId: `x/landscape/assets.ts#${ID}` }),
  );
  writeFileSync(join(dir, "note.txt"), version);
  writeFileSync(join(dir, publish.RECEIPT), publish.receiptOf(dir));
  return dir;
}
const run = (version: string, faults = {}) =>
  publish.replacePackage(staged(version), games, ID, recovery, faults);
const note = (dir: string) => readFileSync(join(dir, "note.txt"), "utf8");
/** A process death leaves exactly the files written so far. */
const truncate = (dir: string) => {
  rmSync(join(dir, publish.RECEIPT), { force: true });
  rmSync(join(dir, "note.txt"), { force: true });
};
const interrupted = () => {
  run("v1");
  cpSync(destination, keep, { recursive: true });
  truncate(destination);
};
const fail = {
  written: () => {
    throw new Error("injected");
  },
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "m0028-"));
  games = join(root, "games");
  recovery = join(root, "recovery");
  destination = join(games, "Artifacts", "Sprites", "Shared", "Terrain", ID);
  keep = join(recovery, ID);
});

describe("M0028 publication recovery", () => {
  test("publishes, leaves identical content alone and replaces", () => {
    expect(run("v1")).toBe("published");
    expect(run("v1")).toBe("unchanged");
    expect(run("v2")).toBe("replaced");
    expect(note(destination)).toBe("v2");
    expect(existsSync(keep)).toBe(false);
  });

  test("a caught failure restores the previous package", () => {
    run("v1");
    expect(() => run("v2", fail)).toThrow("injected");
    expect(note(destination)).toBe("v1");
    publish.verifyPackage(destination);
  });

  test("a retry after interruption never loses the last verified copy", () => {
    interrupted();
    expect(() => run("v2", fail)).toThrow("injected");
    expect(note(destination)).toBe("v1");
    publish.verifyPackage(destination);
  });

  test("a retry after interruption completes the staged package", () => {
    interrupted();
    expect(run("v2")).toBe("replaced");
    expect(note(destination)).toBe("v2");
    expect(existsSync(keep)).toBe(false);
  });

  test("changes nothing when neither copy verifies", () => {
    interrupted();
    writeFileSync(join(keep, "note.txt"), "damaged");
    expect(() => run("v2")).toThrow("neither");
    expect(note(keep)).toBe("damaged");
    expect(existsSync(join(destination, "manifest.json"))).toBe(true);
  });

  test("completes an interrupted first publication", () => {
    expect(() =>
      run("v1", {
        partial: () => {
          throw new Error("injected");
        },
      }),
    ).toThrow("injected");
    expect(run("v1")).toBe("published");
  });

  test("never replaces content it does not own", () => {
    mkdirSync(destination, { recursive: true });
    writeFileSync(join(destination, "other.txt"), "someone else's");
    expect(() => run("v1")).toThrow("unknown content");
    expect(existsSync(join(destination, "other.txt"))).toBe(true);
  });
});
