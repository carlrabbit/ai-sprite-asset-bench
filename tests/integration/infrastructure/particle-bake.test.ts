// Baked effect production without an editor: the real native operation for effects with no
// physical context, writing through the runtime's own filesystem in place of the editor's scoped
// module. Pixels are read back from the written files and compared with the preview's APNG.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import * as zlib from "node:zlib";
import { particlesOf } from "../../../integration/scene";
import type { BakedManifest } from "../../../src/particles/baked";
import {
  type BakedProduction,
  type ProduceParticlesRequest,
  previewParticles,
  produceParticles,
} from "../../../src/plugin/particles";
import { decodeApng } from "../../support/apng";
import { type Decoded, decodePng, fromBase64 } from "../../support/png";

const made: string[] = [];
const scratch = (): string => {
  const dir = fs.mkdtempSync(path.join(tmpdir(), "particle-bake-"));
  made.push(dir);
  return dir;
};

/** Number of the write to fail, counted over one test; 0: none. */
let failWrite = 0;
let writes = 0;
const host = globalThis as { requireNativeModule?: (name: string) => unknown };
beforeAll(() => {
  host.requireNativeModule = (name) => {
    if (name === "path") return path;
    if (name === "zlib") return zlib;
    return {
      ...fs,
      writeFileSync: (p: string, data: Uint8Array, o: { flag?: string }) => {
        if (++writes === failWrite) throw new Error("injected disk full");
        fs.writeFileSync(p, data, o);
      },
    };
  };
});
afterAll(() => {
  delete host.requireNativeModule;
  for (const d of made) fs.rmSync(d, { recursive: true, force: true });
});

const smoke = particlesOf(
  "productions/particle_reference/smoke.ts#smoke",
  "review",
);
const request = (
  outputDir: string,
  extra: Partial<ProduceParticlesRequest> = {},
): ProduceParticlesRequest => ({
  bundle: smoke.bundle,
  target: smoke.bundle.target as ProduceParticlesRequest["target"],
  occurrenceId: "review",
  outputDir,
  ...extra,
});

async function bake(extra: Partial<ProduceParticlesRequest>) {
  const dir = path.join(scratch(), "pkg");
  const r = await produceParticles(request(dir, extra));
  if (!r.ok) throw new Error(r.failure.message);
  const manifest = JSON.parse(
    fs.readFileSync(path.join(dir, "manifest.json"), "utf8"),
  ) as BakedManifest;
  const frame = (sequence: number, k: number): Decoded =>
    decodePng(
      new Uint8Array(
        fs.readFileSync(
          path.join(dir, manifest.sequences[sequence]?.framePaths[k] as string),
        ),
      ),
    );
  return { dir, manifest, result: r.production as BakedProduction, frame };
}

/** The image on a canvas of the common lattice; its pixels outside must all be transparent. */
function onLattice(
  image: Decoded,
  offset: readonly [number, number],
): Map<string, string> {
  const out = new Map<string, string>();
  for (let y = 0; y < image.height; y++)
    for (let x = 0; x < image.width; x++) {
      const p = image.data.subarray(
        (y * image.width + x) * 4,
        (y * image.width + x) * 4 + 4,
      );
      if (p[3]) out.set(`${offset[0] + x},${offset[1] + y}`, [...p].join(","));
    }
  return out;
}

const files = (dir: string): string[] =>
  (fs.readdirSync(dir, { recursive: true }) as string[])
    .map((f) => f.replaceAll("\\", "/"))
    .filter((f) => fs.statSync(path.join(dir, f)).isFile())
    .sort();

describe("baked standalone effect", () => {
  test("frames equal the preview on the common lattice, with its timing", async () => {
    // past the horizon, so the tail and the empty terminal sample are part of it
    const animate = { from: 0, to: 5.4, fps: 12 };
    const baked = await bake({ animate });
    const shown = await previewParticles({
      bundle: smoke.bundle,
      target: smoke.bundle.target as ProduceParticlesRequest["target"],
      occurrenceId: "review",
      animate,
    });
    if (!shown.ok) throw new Error(shown.failure.message);
    const { manifest, frame, result } = baked;

    expect(manifest.kind).toBe("baked_particle_effect");
    expect(manifest.occurrenceId).toBe("review");
    expect(manifest.context).toBeNull();
    expect(manifest.animation).toMatchObject({
      fromSeconds: 0,
      toSeconds: 5.4,
      fps: 12,
      playback: "once",
    });
    expect([result.sequences, result.frames]).toEqual([4, 66]);
    expect(manifest.frames.at(-1)?.timeSeconds).toBe(5.4);
    expect(manifest.frames[64]?.timeSeconds).toBeCloseTo(64 / 12, 12);
    // the last interval is short: 5.4 is no whole number of frames
    expect(manifest.frames[64]?.durationSeconds).toBeCloseTo(5.4 - 64 / 12, 3);
    expect(
      manifest.sequences.map((s) => [s.orientationIndex, s.directionIndex]),
    ).toEqual([
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
    ]);
    expect(files(baked.dir)).toEqual(
      [
        "manifest.json",
        ...manifest.sequences.flatMap((s) => s.framePaths),
      ].sort(),
    );

    let partial = 0;
    manifest.sequences.forEach((s, i) => {
      const view = manifest.profile.views[s.directionIndex]?.name;
      const turn = manifest.profile.orientations[s.orientationIndex]?.name;
      const preview = shown.preview.animations.find(
        (a) => a.view === view && a.orientation === turn,
      );
      if (!preview) throw new Error("missing preview");
      const apng = decodeApng(fromBase64(preview.apng as string));
      expect(apng.frames.length).toBe(s.framePaths.length);
      apng.frames.forEach((f, k) => {
        const image = frame(i, k);
        expect([image.width, image.height]).toEqual([s.width, s.height]);
        expect(manifest.frames[k]?.durationSeconds).toBeCloseTo(f.delay, 9);
        expect(onLattice(image, s.offset)).toEqual(
          onLattice(f.image, preview.offset),
        );
        for (let p = 3; p < image.data.length; p += 4)
          if (image.data[p] && (image.data[p] as number) < 255) partial++;
      });
      expect(frame(i, 65).data.every((v) => v === 0)).toBe(true);
    });
    expect(partial).toBeGreaterThan(0);
  }, 60_000);

  test("a loop omits the endpoint; repeating a production gives the same bytes", async () => {
    const animate = { from: 1, to: 2, loop: true };
    const [a, b] = [await bake({ animate }), await bake({ animate })];
    expect(a.manifest.animation.playback).toBe("loop");
    expect(a.manifest.frames.map((f) => f.timeSeconds)).toEqual(
      Array.from({ length: 12 }, (_, k) => 1 + k / 12),
    );
    expect(files(a.dir)).toEqual(files(b.dir));
    for (const f of files(a.dir))
      expect(
        fs
          .readFileSync(path.join(a.dir, f))
          .equals(fs.readFileSync(path.join(b.dir, f))),
      ).toBe(true);
  });

  test("an interval without particles keeps every frame on the one pixel canvas", async () => {
    const { manifest, frame } = await bake({ animate: { from: 6, to: 6.5 } });
    expect(manifest.frames).toHaveLength(7);
    for (const [i, s] of manifest.sequences.entries()) {
      expect([s.width, s.height, ...s.offset]).toEqual([1, 1, 0, 0]);
      expect(s.framePaths).toHaveLength(7);
      expect([...frame(i, 3).data]).toEqual([0, 0, 0, 0]);
    }
  });

  test("an interval of no length is one terminal frame, in preview and production", async () => {
    const animate = { from: 0, to: 0 };
    const { manifest } = await bake({ animate });
    expect(manifest.frames).toEqual([
      { index: 0, timeSeconds: 0, durationSeconds: 1 / 12 },
    ]);
    const shown = await previewParticles({
      bundle: smoke.bundle,
      target: smoke.bundle.target as ProduceParticlesRequest["target"],
      animate,
    });
    expect(shown.ok && shown.preview.animations[0]?.frames).toBe(1);
  });

  test("invalid requests create nothing", async () => {
    const dir = path.join(scratch(), "pkg");
    const bad: [unknown, RegExp][] = [
      [{ from: 2, to: 1 }, /non-empty/],
      [{ from: -1, to: 1 }, /non-empty/],
      [{ from: 0, to: 1, fps: 0 }, /fps/],
      [{ from: 0, to: 1, loop: "yes" }, /boolean/],
      [{ from: 1, to: 1, loop: true }, /cannot loop/],
      [{ from: 0, to: 1e7 }, /cannot be listed/],
    ];
    for (const [animate, message] of bad) {
      const r = await produceParticles(
        request(dir, { animate: animate as never }),
      );
      expect(r.ok === false && r.failure.message).toMatch(message);
      expect(fs.existsSync(dir)).toBe(false);
    }
    const visual = {
      ...smoke.bundle,
      target: {
        kind: "particle_visual" as const,
        variantId: smoke.bundle.visuals[0]?.variantId as string,
      },
    };
    const still = await produceParticles({
      bundle: visual,
      target: visual.target,
      outputDir: dir,
      animate: { from: 0, to: 1 },
    });
    expect(still.ok === false && still.failure.message).toMatch(/no time/);
    expect(fs.existsSync(dir)).toBe(false);
  });

  test("a failed write removes the package; an existing destination is untouched", async () => {
    const dir = path.join(scratch(), "pkg");
    const animate = { from: 1, to: 2 };
    for (const n of [1, 30, 53]) {
      // the first frame, a middle one and the manifest of 4 x 13 frames
      writes = 0;
      failWrite = n;
      const r = await produceParticles(request(dir, { animate }));
      failWrite = 0;
      expect(r.ok === false && r.failure.message).toMatch(
        /injected disk full.*No package was published/,
      );
      expect(fs.existsSync(dir)).toBe(false);
    }
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, "mine"), "kept");
    const r = await produceParticles(request(dir, { animate }));
    expect(r.ok === false && r.failure.code).toBe("production.output-exists");
    expect(files(dir)).toEqual(["mine"]);
  });
});
