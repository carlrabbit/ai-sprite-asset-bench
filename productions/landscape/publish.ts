// M0028 publication to the shared Games workspace (docs/SHARED-ARTIFACTS.md). Only the package
// directories of this collection are ever written, replaced or removed.
//
//   bun productions/landscape/publish.ts seal     --stage <dir> --revision <commit> [--previous <dir>]
//   bun productions/landscape/publish.ts publish  --stage <dir> --games <root> --recovery <dir>
//   bun productions/landscape/publish.ts verify   --games <root>
//   bun productions/landscape/publish.ts demo     --stage <dir> --games <root> --recovery <dir>
//   bun productions/landscape/publish.ts review   --from <dir> --games <root>
//
// The Games root may also come from GAMES_ROOT. A receipt (`SHA256SUMS`) has one line per package
// file except itself: 64 lowercase hex, two spaces, slash-separated relative path, sorted by path.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { ENTRIES } from "./catalogue";
import { readPng } from "./png";
import { AZIMUTH, ELEVATION, PIXELS_PER_METRE } from "./view";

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
    p.pixelsPerUnit !== PIXELS_PER_METRE ||
    p.elevationDegrees !== ELEVATION ||
    p.depthMin !== -16 ||
    p.depthMax !== 16 ||
    p.ambient !== 0.5 ||
    p.lightingSpace !== "world" ||
    p.channels.join() !== "color,depth" ||
    m.directions.length !== 1 ||
    m.directions[0].azimuthDegrees !== AZIMUTH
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
function seal(stage: string, revision: string, kept: ReadonlySet<string>) {
  let near = -Infinity;
  let far = Infinity;
  for (const e of ENTRIES) {
    const root = join(stage, e.id);
    if (kept.has(e.id)) {
      const facts = checkPackage(root);
      near = Math.max(near, facts.near);
      far = Math.min(far, facts.far);
      continue;
    }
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
    `sealed ${ENTRIES.length - kept.size} packages, retained ${kept.size}; covered depth ${far.toFixed(3)} .. ${near.toFixed(3)} m within [-16, 16]`,
  );
}

/** True when the directory is a complete package matching its own receipt. */
const verified = (root: string): boolean => {
  if (!existsSync(root)) return false;
  try {
    verifyPackage(root);
    return true;
  } catch {
    return false;
  }
};

/** Only content this collection published is ever replaced or restored. */
function assertOwned(root: string, id: string) {
  const manifest = join(root, "manifest.json");
  if (!existsSync(manifest)) {
    if (files(root).length === 0) return;
    throw new Error(`${root}: unknown content, not replaced`);
  }
  const source = JSON.parse(readFileSync(manifest, "utf8")).sourceId as string;
  if (id !== DISPOSABLE && !source.endsWith(`${OWNER}${id}`))
    throw new Error(`${root}: not an M0028 package, not replaced`);
}

/** Test hooks: `partial` runs after the first file is written, `written` before verification. */
export interface Faults {
  readonly partial?: (destination: string) => void;
  readonly written?: (destination: string) => void;
}

/**
 * Writes a verified package over a directory. The receipt goes last, so an interrupted copy never
 * passes verification.
 */
function install(from: string, to: string, faults: Faults = {}) {
  rmSync(to, { recursive: true, force: true });
  const order = [...files(from).filter((p) => p !== RECEIPT), RECEIPT];
  order.forEach((path, n) => {
    mkdirSync(dirname(join(to, path)), { recursive: true });
    cpSync(join(from, path), join(to, path));
    if (n === 0) faults.partial?.(to);
  });
  faults.written?.(to);
  verifyPackage(to);
}

/**
 * Replaces one assigned package directory with a sealed staged one.
 *
 * The recovery directory is state that must be reused by every retry. `<recovery>/<id>` is the last
 * verified published package: it appears only complete and verified, and is removed only once the
 * destination verifies. `<id>.pending` records that this publisher was writing the destination.
 * A retry over an unverified destination first restores the recovery copy; if neither verifies,
 * nothing is changed.
 */
export function replacePackage(
  staged: string,
  games: string,
  id: string,
  recovery: string,
  faults: Faults = {},
): "unchanged" | "published" | "replaced" {
  verifyPackage(staged);
  const destination = join(games, ...TERRAIN, id);
  const keep = join(recovery, id);
  const pending = join(recovery, `${id}.pending`);
  const settle = () => {
    rmSync(keep, { recursive: true, force: true });
    rmSync(pending, { force: true });
  };

  // An earlier attempt left a recovery copy behind.
  if (existsSync(keep) && !verified(destination)) {
    if (!verified(keep))
      throw new Error(
        `${id}: neither destination nor recovery copy verifies; both left untouched (${keep})`,
      );
    assertOwned(keep, id);
    install(keep, destination);
    console.log(`${id}: restored the last verified package before retrying`);
  }

  const existed = existsSync(destination);
  const good = existed && verified(destination);
  if (good) {
    assertOwned(destination, id);
    if (
      readFileSync(join(destination, RECEIPT), "utf8") ===
      readFileSync(join(staged, RECEIPT), "utf8")
    ) {
      settle();
      return "unchanged";
    }
    // The destination verifies, so any older recovery copy is resolved.
    settle();
    mkdirSync(recovery, { recursive: true });
    const partial = `${keep}.partial`;
    install(destination, partial);
    renameSync(partial, keep);
  } else if (existed && !existsSync(pending)) {
    // Damaged, with nothing to recover: only replace what is recognisably ours.
    assertOwned(destination, id);
  }

  mkdirSync(recovery, { recursive: true });
  writeFileSync(pending, readFileSync(join(staged, RECEIPT)));
  try {
    install(staged, destination, faults);
  } catch (error) {
    // Restore, and keep the recovery copy unless the restored package verifies.
    if (good) install(keep, destination);
    else rmSync(destination, { recursive: true, force: true });
    settle();
    throw error;
  }
  settle();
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

/** Closure, rejection, interruption and recovery on a disposable assigned package only. */
function demo(stage: string, games: string, recovery: string) {
  const work = join(recovery, "demo");
  rmSync(work, { recursive: true, force: true });
  const make = (name: string) => {
    const root = join(work, name);
    cpSync(join(stage, "ground_earth_a"), root, { recursive: true });
    writeFileSync(join(root, "note.txt"), `${name}\n`);
    if (name === "v1") writeFileSync(join(root, "obsolete.txt"), "v1\n");
    writeFileSync(join(root, RECEIPT), receiptOf(root));
    return root;
  };
  const [v1, v2, v3] = [make("v1"), make("v2"), make("v3")] as const;
  const destination = join(games, ...TERRAIN, DISPOSABLE);
  const keep = join(recovery, DISPOSABLE);
  if (existsSync(destination)) throw new Error(`${destination} already exists`);
  rmSync(keep, { recursive: true, force: true });
  const note = (root: string) =>
    readFileSync(join(root, "note.txt"), "utf8").trim();
  const expect = (what: string, ok: boolean) => {
    if (!ok) throw new Error(`demo failed: ${what}`);
    console.log(what);
  };
  const run = (staged: string, faults?: Faults) =>
    replacePackage(staged, games, DISPOSABLE, recovery, faults);

  console.log(`v1 ${run(v1)}`);
  console.log(`v2 ${run(v2)}`);
  expect(
    "successful replacement removed the obsolete v1 file",
    !existsSync(join(destination, "obsolete.txt")),
  );
  rejects("missing file", () =>
    run(v3, { written: (d) => rmSync(join(d, "manifest.json")) }),
  );
  rejects("changed file", () =>
    run(v3, {
      written: (d) => writeFileSync(join(d, "note.txt"), "damaged\n"),
    }),
  );
  expect(
    "caught failures restored v2 and verified it",
    verified(destination) && note(destination) === "v2",
  );

  // A real interruption: another process exits with the destination partly written.
  const child = spawnSync(
    process.execPath,
    [
      import.meta.filename,
      "interrupt",
      "--staged",
      v3,
      "--games",
      games,
      "--recovery",
      recovery,
    ],
    { stdio: "inherit" },
  );
  expect("publisher process exited mid-copy", child.status === 9);
  expect(
    "left behind: partial destination and a verified v2 recovery copy",
    !verified(destination) && verified(keep) && note(keep) === "v2",
  );
  rejects("retry with a failure of its own", () =>
    run(v3, { written: (d) => rmSync(join(d, "manifest.json")) }),
  );
  expect(
    "v2 restored again",
    verified(destination) && note(destination) === "v2",
  );
  spawnSync(
    process.execPath,
    [
      import.meta.filename,
      "interrupt",
      "--staged",
      v3,
      "--games",
      games,
      "--recovery",
      recovery,
    ],
    { stdio: "inherit" },
  );
  console.log(`retry after a second interruption: v3 ${run(v3)}`);
  expect(
    "v3 verified on the mount, recovery copy released",
    verified(destination) && note(destination) === "v3" && !existsSync(keep),
  );
  rmSync(destination, { recursive: true, force: true });
  rmSync(work, { recursive: true, force: true });
  console.log("disposable package removed");
}

/** Replaces the sealed stage of every package whose native files did not change. */
function retain(stage: string, previous: string): string[] {
  const native = (root: string) =>
    files(root)
      .filter((p) => p !== RECEIPT && p !== PROVENANCE)
      .map((p) => `${digest(join(root, p))}  ${p}`)
      .join("\n");
  return ENTRIES.filter((e) => {
    const old = join(previous, e.id);
    if (!verified(old) || native(old) !== native(join(stage, e.id)))
      return false;
    rmSync(join(stage, e.id), { recursive: true, force: true });
    cpSync(old, join(stage, e.id), { recursive: true });
    return true;
  }).map((e) => e.id);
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
  if (command === "seal") {
    const stage = resolve(arg("stage"));
    const previous = process.argv.includes("--previous")
      ? resolve(arg("previous"))
      : null;
    const kept = previous ? retain(stage, previous) : [];
    seal(stage, arg("revision"), new Set(kept));
    console.log(`retained: ${kept.join(" ") || "none"}`);
  } else if (command === "interrupt")
    replacePackage(
      resolve(arg("staged")),
      games(),
      DISPOSABLE,
      resolve(arg("recovery")),
      { partial: () => process.exit(9) },
    );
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
    // every destination: its receipt closure and the common profile, so no mixed collection passes
    for (const e of ENTRIES) {
      total += verifyPackage(join(terrain, e.id));
      checkPackage(join(terrain, e.id));
    }
    const known = new Set(ENTRIES.map((e) => e.id));
    const other = readdirSync(terrain).filter(
      (n) => !known.has(n) && n !== "desktop.ini",
    );
    console.log(
      `verified ${ENTRIES.length} packages on the common profile, ${total} files; other entries under Terrain: ${other.join(", ") || "none"}`,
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
