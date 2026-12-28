// M0028 publication to the shared Games workspace (docs/SHARED-ARTIFACTS.md). Only the package
// directories of this collection are ever written, replaced or removed.
//
//   bun productions/landscape/publish.ts seal     --stage <dir> --revision <commit>
//   bun productions/landscape/publish.ts publish  --stage <dir> --games <root> --recovery <dir>
//   bun productions/landscape/publish.ts verify   --games <root>
//   bun productions/landscape/publish.ts demo     --stage <dir> --games <root> --recovery <dir>
//   bun productions/landscape/publish.ts review   --from <dir> --games <root>
//
// The Games root may also come from GAMES_ROOT. A receipt (`SHA256SUMS`) has one line per package
// file except itself: 64 lowercase hex, two spaces, slash-separated relative path, sorted by path.

import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { ENTRIES } from "./catalogue";
import { readPng } from "./png";

export const RECEIPT = "SHA256SUMS";
const PROVENANCE = "provenance.json";
const DISPOSABLE = "_m0028_disposable";
const OWNER = "landscape/assets.ts#";
const TERRAIN = ["Artifacts", "Sprites", "Shared", "Terrain"];
const REVIEW = ["Review", "SpriteBench", "M0028"];

const files = (root: string): string[] =>
  readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) =>
      relative(root, join(e.parentPath, e.name)).replaceAll("\\", "/"),
    )
    // Explorer and Drive metadata are not package content.
    .filter((p) => !p.endsWith("desktop.ini"))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

const digest = (file: string) =>
  createHash("sha256").update(readFileSync(file)).digest("hex");

export const receiptOf = (root: string): string =>
  files(root)
    .filter((p) => p !== RECEIPT)
    .map((p) => `${digest(join(root, p))}  ${p}\n`)
    .join("");

/** Refuses a package whose files are missing, changed or in excess of its receipt. */
export function verifyPackage(root: string): number {
  if (!existsSync(join(root, RECEIPT))) throw new Error(`${root}: no receipt`);
  const listed = new Map(
    readFileSync(join(root, RECEIPT), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const m = /^([0-9a-f]{64}) {2}([^/\\][^\\]*)$/.exec(line);
        if (!m || m[2]?.split("/").includes(".."))
          throw new Error(`${root}: malformed receipt line`);
        return [m[2] as string, m[1] as string] as const;
      }),
  );
  if (!listed.has("manifest.json"))
    throw new Error(`${root}: receipt does not cover manifest.json`);
  for (const [path, hash] of listed) {
    if (!existsSync(join(root, path)))
      throw new Error(`${root}: missing ${path}`);
    if (digest(join(root, path)) !== hash)
      throw new Error(`${root}: changed ${path}`);
  }
  for (const path of files(root))
    if (path !== RECEIPT && !listed.has(path))
      throw new Error(`${root}: unlisted file ${path}`);
  return listed.size;
}

/** Native package facts: profile, references, coverage and actual depth extent. */
export function checkPackage(root: string) {
  const m = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
  const p = m.profile;
  const fail = (why: string): never => {
    throw new Error(`${root}: ${why}`);
  };
  if (m.schemaVersion !== 3) fail("not schema 3");
  if (
    p.pixelsPerUnit !== 32 ||
    p.elevationDegrees !== 35 ||
    p.depthMin !== -16 ||
    p.depthMax !== 16 ||
    p.ambient !== 0.5 ||
    p.lightingSpace !== "world" ||
    p.channels.join() !== "color,depth" ||
    m.directions.length !== 1 ||
    m.directions[0].azimuthDegrees !== 315
  )
    fail("not the common profile");
  const referenced = new Set(["manifest.json", PROVENANCE]);
  let near = -Infinity;
  let far = Infinity;
  let covered = 0;
  for (const s of m.sprites) {
    if (!s.colorPath) continue;
    referenced.add(s.colorPath).add(s.depthPath);
    const color = readPng(join(root, s.colorPath));
    const depth = readPng(join(root, s.depthPath));
    if (color.width !== depth.width || color.height !== depth.height)
      fail("color and depth sizes differ");
    for (let i = 0; i < color.data.length; i += 4) {
      const a = color.data[i + 3] as number;
      if ((a !== 0 && a !== 255) || a !== depth.data[i + 3])
        fail("coverage is not binary and matching");
      if (!a) continue;
      const q = (depth.data[i] as number) * 256 + (depth.data[i + 1] as number);
      const d = -16 + (q * 32) / 65535;
      near = Math.max(near, d);
      far = Math.min(far, d);
      covered++;
    }
  }
  if (!covered) fail("no covered pixel");
  for (const map of m.spatial.maps)
    for (const e of map.entries) if (e.path) referenced.add(e.path);
  for (const path of referenced)
    if (path !== PROVENANCE && !existsSync(join(root, path)))
      fail(`referenced file ${path} is absent`);
  for (const path of files(root))
    if (path !== RECEIPT && !referenced.has(path))
      fail(`unreferenced file ${path}`);
  return { sourceId: m.sourceId as string, near, far, covered };
}

/** Validates every staged package, then writes its provenance and receipt. */
function seal(stage: string, revision: string) {
  let near = -Infinity;
  let far = Infinity;
  for (const e of ENTRIES) {
    const root = join(stage, e.id);
    writeFileSync(
      join(root, PROVENANCE),
      `${JSON.stringify(
        {
          id: e.id,
          sourceRevision: revision,
          source: "productions/landscape/assets.ts",
          profile: `productions/landscape/profiles.ts#${e.family}`,
          regenerate: `bun productions/landscape/batch.ts --out <new dir> --jobs <jobs.json> --only ${e.id} && bun run asset -- batch --file <jobs.json>`,
        },
        null,
        1,
      )}\n`,
    );
    rmSync(join(root, RECEIPT), { force: true });
    const facts = checkPackage(root);
    if (!facts.sourceId.endsWith(`${OWNER}${e.id}`))
      throw new Error(`${root}: unexpected source ${facts.sourceId}`);
    near = Math.max(near, facts.near);
    far = Math.min(far, facts.far);
    writeFileSync(join(root, RECEIPT), receiptOf(root));
    verifyPackage(root);
  }
  console.log(
    `sealed ${ENTRIES.length} packages; covered depth ${far.toFixed(3)} .. ${near.toFixed(3)} m within [-16, 16]`,
  );
}

/** An existing destination is replaced only if this collection published it. */
function assertOwned(destination: string, id: string) {
  const manifest = join(destination, "manifest.json");
  if (!existsSync(manifest)) {
    if (files(destination).length === 0) return;
    throw new Error(`${destination}: unknown content, not replaced`);
  }
  const source = JSON.parse(readFileSync(manifest, "utf8")).sourceId as string;
  if (id !== DISPOSABLE && !source.endsWith(`${OWNER}${id}`))
    throw new Error(`${destination}: not an M0028 package, not replaced`);
}

/**
 * Replaces one assigned package directory with a sealed staged one: recovery copy first, mounted
 * digest verification after, restore on failure. `fault` injects a failure for the demonstration.
 */
export function replacePackage(
  staged: string,
  games: string,
  id: string,
  recovery: string,
  fault?: (destination: string) => void,
): "unchanged" | "published" | "replaced" {
  verifyPackage(staged);
  const destination = join(games, ...TERRAIN, id);
  const existed = existsSync(destination);
  const keep = join(recovery, id);
  if (existed) {
    assertOwned(destination, id);
    if (
      existsSync(join(destination, RECEIPT)) &&
      readFileSync(join(destination, RECEIPT), "utf8") ===
        readFileSync(join(staged, RECEIPT), "utf8")
    ) {
      try {
        verifyPackage(destination);
        return "unchanged";
      } catch {
        // fall through and rewrite the damaged copy
      }
    }
    rmSync(keep, { recursive: true, force: true });
    cpSync(destination, keep, { recursive: true });
  }
  try {
    rmSync(destination, { recursive: true, force: true });
    mkdirSync(dirname(destination), { recursive: true });
    cpSync(staged, destination, { recursive: true });
    fault?.(destination);
    verifyPackage(destination);
  } catch (error) {
    rmSync(destination, { recursive: true, force: true });
    if (existed) cpSync(keep, destination, { recursive: true });
    throw error;
  }
  rmSync(keep, { recursive: true, force: true });
  return existed ? "replaced" : "published";
}

const rejects = (what: string, action: () => unknown) => {
  try {
    action();
  } catch (error) {
    console.log(
      `rejected ${what}: ${(error as Error).message.split(": ").pop()}`,
    );
    return;
  }
  throw new Error(`${what} was accepted`);
};

/** Closure, rejection, replacement and recovery on a disposable assigned package only. */
function demo(stage: string, games: string, recovery: string) {
  const work = join(recovery, "demo");
  rmSync(work, { recursive: true, force: true });
  const make = (name: string, edit: (root: string) => void) => {
    const root = join(work, name);
    cpSync(join(stage, "ground_earth_a"), root, { recursive: true });
    edit(root);
    writeFileSync(join(root, RECEIPT), receiptOf(root));
    return root;
  };
  const v1 = make("v1", (r) => writeFileSync(join(r, "obsolete.txt"), "v1\n"));
  const v2 = make("v2", (r) => writeFileSync(join(r, "note.txt"), "v2\n"));
  const v3 = make("v3", (r) => writeFileSync(join(r, "note.txt"), "v3\n"));
  const destination = join(games, ...TERRAIN, DISPOSABLE);
  if (existsSync(destination)) throw new Error(`${destination} already exists`);
  console.log(`v1 ${replacePackage(v1, games, DISPOSABLE, recovery)}`);
  console.log(`v2 ${replacePackage(v2, games, DISPOSABLE, recovery)}`);
  if (existsSync(join(destination, "obsolete.txt")))
    throw new Error("obsolete file survived replacement");
  console.log("obsolete v1 file removed by the replacement");
  rejects("missing file", () =>
    replacePackage(v3, games, DISPOSABLE, recovery, (d) =>
      rmSync(join(d, "manifest.json")),
    ),
  );
  verifyPackage(destination);
  rejects("changed file", () =>
    replacePackage(v3, games, DISPOSABLE, recovery, (d) =>
      writeFileSync(join(d, "note.txt"), "damaged\n"),
    ),
  );
  verifyPackage(destination);
  if (readFileSync(join(destination, "note.txt"), "utf8") !== "v2\n")
    throw new Error("recovery did not restore v2");
  console.log("v2 restored and verified after both failed replacements");
  rmSync(destination, { recursive: true, force: true });
  rmSync(work, { recursive: true, force: true });
  console.log("disposable package removed");
}

if (import.meta.main) {
  const [command] = process.argv.slice(2);
  const arg = (name: string, fallback?: string): string => {
    const i = process.argv.indexOf(`--${name}`);
    const value = i < 0 ? fallback : process.argv[i + 1];
    if (!value) throw new Error(`--${name} is required`);
    return value;
  };
  const games = () => {
    const root = resolve(arg("games", process.env.GAMES_ROOT));
    for (const part of ["Artifacts", "Review"])
      if (!existsSync(join(root, part)))
        throw new Error(`${root} is not a mounted Games workspace`);
    return root;
  };
  if (command === "seal") seal(resolve(arg("stage")), arg("revision"));
  else if (command === "publish") {
    const root = games();
    const stage = resolve(arg("stage"));
    const recovery = resolve(arg("recovery"));
    for (const e of ENTRIES) verifyPackage(join(stage, e.id));
    const counts: Record<string, number> = {};
    for (const e of ENTRIES) {
      const result = replacePackage(join(stage, e.id), root, e.id, recovery);
      counts[result] = (counts[result] ?? 0) + 1;
    }
    console.log(JSON.stringify(counts));
  } else if (command === "verify") {
    const terrain = join(games(), ...TERRAIN);
    let total = 0;
    for (const e of ENTRIES) total += verifyPackage(join(terrain, e.id));
    const known = new Set(ENTRIES.map((e) => e.id));
    const other = readdirSync(terrain).filter(
      (n) => !known.has(n) && n !== "desktop.ini",
    );
    console.log(
      `verified ${ENTRIES.length} packages, ${total} files; other entries under Terrain: ${other.join(", ") || "none"}`,
    );
  } else if (command === "demo")
    demo(resolve(arg("stage")), games(), resolve(arg("recovery")));
  else if (command === "review") {
    const destination = join(games(), ...REVIEW);
    const from = resolve(arg("from"));
    rmSync(destination, { recursive: true, force: true });
    cpSync(from, destination, { recursive: true });
    writeFileSync(join(destination, RECEIPT), receiptOf(destination));
    for (const path of files(from))
      if (digest(join(from, path)) !== digest(join(destination, path)))
        throw new Error(`review copy differs: ${path}`);
    console.log(`review evidence: ${files(destination).length} files`);
  } else throw new Error("command: seal | publish | verify | demo | review");
}
