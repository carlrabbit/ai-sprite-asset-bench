// Vegetation: each family has its own silhouette and construction. Woody structure (`wood`) and
// leaves (`foliage`) are separate components so a consumer can select either. Stems and leaves are
// integer-centimetre boxes; nothing is a billboard. Origin at the foot, centred, y = 0 ground.

import {
  model,
  type PieceInput,
  physicalAsset,
} from "ai-sprite-asset-bench/author";
import { component, MAT, noise } from "./kit";

type P = readonly [number, number, number];

class Pieces {
  readonly list: PieceInput[] = [];
  constructor(private readonly prefix: string) {}
  /** Box centred on x,z with its base at y. */
  add(center: P, size: P, material: string): void {
    const s = size.map((v) => Math.max(1, Math.round(v))) as [
      number,
      number,
      number,
    ];
    this.list.push({
      key: `${this.prefix}_${this.list.length}`,
      minCm: [
        Math.round(center[0] - s[0] / 2),
        Math.max(0, Math.round(center[1])),
        Math.round(center[2] - s[2] / 2),
      ],
      sizeCm: s,
      material,
    });
  }
  /** A tapering limb of stacked boxes from a to b. */
  limb(a: P, b: P, r0: number, r1: number, material: string): void {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const steps = Math.max(1, Math.ceil(length / Math.max(2, r1 * 0.8)));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const r = r0 + (r1 - r0) * t;
      this.add(
        [
          a[0] + (b[0] - a[0]) * t,
          a[1] + (b[1] - a[1]) * t - r / 2,
          a[2] + (b[2] - a[2]) * t,
        ],
        [r, r, r],
        material,
      );
    }
  }
}

/** A ragged leaf clump: a core with offset lobes, lighter lobes toward the top. */
function clump(
  leaves: Pieces,
  at: P,
  radius: P,
  tones: readonly [string, string, string],
  seed: number,
  lobes: number,
  leaf: number,
): void {
  for (let i = 0; i < lobes; i++) {
    const u = noise(i, seed, 1) * 2 - 1;
    const v = noise(i, seed, 2) * 2 - 1;
    const a = noise(i, seed, 3) * Math.PI * 2;
    const r = Math.sqrt(1 - u * u) * (0.45 + 0.55 * noise(i, seed, 4));
    const p: P = [
      at[0] + Math.cos(a) * r * radius[0],
      at[1] + u * radius[1],
      at[2] + Math.sin(a) * r * radius[2],
    ];
    const s = leaf * (0.7 + 0.6 * noise(i, seed, 5));
    const tone = u + v * 0.35 > 0.4 ? 2 : u + v * 0.35 < -0.3 ? 0 : 1;
    leaves.add(p, [s, s * 0.62, s * 0.9], tones[tone] as string);
  }
}

const asset = (name: string, wood: Pieces | null, foliage: Pieces) =>
  physicalAsset({
    key: name,
    model: model({
      key: name,
      children: [
        ...(wood && wood.list.length > 0
          ? [component(name, "wood", { pieces: wood.list })]
          : []),
        component(name, "foliage", { pieces: foliage.list }),
      ],
    }),
  });

/** A tuft of narrow dry blades splaying from a compact base. */
export function dryGrass(
  name: string,
  heightCm: number,
  spreadCm: number,
  blades: number,
  seed: number,
) {
  const leaves = new Pieces("b");
  const tones = [MAT.straw, MAT.dryGrassLight, MAT.dryGrass, MAT.dryGrassDark];
  for (let i = 0; i < blades; i++) {
    const a = noise(i, seed, 1) * Math.PI * 2;
    const lean = 0.15 + noise(i, seed, 2) * 0.85;
    const h = heightCm * (0.55 + 0.45 * noise(i, seed, 3)) * (1 - lean * 0.25);
    const base = noise(i, seed, 4) * spreadCm * 0.12;
    const tone = tones[Math.floor(noise(i, seed, 5) * tones.length)] as string;
    const segments = 4;
    for (let k = 0; k < segments; k++) {
      const t = (k + 0.5) / segments;
      const out = base + lean * spreadCm * 0.5 * t * t;
      leaves.add(
        [Math.cos(a) * out, (h * k) / segments, Math.sin(a) * out],
        [5, h / segments + 2, 5],
        tone,
      );
    }
  }
  // Compact straw base.
  leaves.add(
    [0, 0, 0],
    [spreadCm * 0.22, heightCm * 0.18, spreadCm * 0.2],
    MAT.dryGrassDark,
  );
  return asset(name, null, leaves);
}

/** Low wind-shaped coastal scrub: a crown leaning toward +X over short twisted stems. */
export function coastalScrub(
  name: string,
  heightCm: number,
  spreadCm: number,
  seed: number,
) {
  const wood = new Pieces("w");
  const leaves = new Pieces("l");
  const half = spreadCm / 2;
  const tones = [MAT.leafDark, MAT.leaf, MAT.leafLight] as const;
  for (let i = 0; i < 11; i++) {
    const t = i / 10;
    const x = -half * 0.65 + t * half * 1.35;
    const z = Math.sin(i * 2.4) * half * 0.55 + (noise(i, seed, 1) - 0.5) * 16;
    const y = heightCm * (0.25 + 0.45 * t + 0.15 * noise(i, seed, 2));
    wood.limb([-half * 0.3, 0, 0], [x, y, z], 6, 3, MAT.barkDark);
    clump(
      leaves,
      [x + 6, y - 2, z],
      [half * 0.34, heightCm * 0.24, half * 0.38],
      tones,
      seed + i,
      28,
      15,
    );
  }
  clump(
    leaves,
    [-half * 0.35, heightCm * 0.14, half * 0.2],
    [half * 0.4, heightCm * 0.14, half * 0.35],
    tones,
    seed + 40,
    20,
    12,
  );
  return asset(name, wood, leaves);
}

/** Open dry shrub: visible branching woody frame with sparse grey-olive tufts. */
export function dryShrub(
  name: string,
  heightCm: number,
  spreadCm: number,
  seed: number,
) {
  const wood = new Pieces("w");
  const leaves = new Pieces("l");
  const half = spreadCm / 2;
  const tones = [MAT.dryGrassDark, "#78804F", MAT.leafLight] as const;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + noise(i, seed, 1) * 0.6;
    const reach = half * (0.45 + 0.5 * noise(i, seed, 2));
    const top = heightCm * (0.55 + 0.45 * noise(i, seed, 3));
    const mid: P = [
      Math.cos(a) * reach * 0.45,
      top * 0.55,
      Math.sin(a) * reach * 0.45,
    ];
    const end: P = [Math.cos(a) * reach, top, Math.sin(a) * reach];
    wood.limb([0, 0, 0], mid, 7, 5, MAT.bark);
    wood.limb(mid, end, 5, 3, MAT.barkLight);
    const fork: P = [
      mid[0] + Math.cos(a + 1) * reach * 0.35,
      mid[1] + heightCm * 0.22,
      mid[2] + Math.sin(a + 1) * reach * 0.35,
    ];
    wood.limb(mid, fork, 4, 3, MAT.bark);
    for (const [j, p] of [end, fork].entries())
      clump(
        leaves,
        [p[0], p[1] - 4, p[2]],
        [half * 0.2, heightCm * 0.09, half * 0.2],
        tones,
        seed + i * 3 + j,
        9,
        10,
      );
  }
  return asset(name, wood, leaves);
}

/** Spreading dryland tree: forked trunk and a broad, flat, asymmetric layered crown. */
export function drylandTree(
  name: string,
  heightCm: number,
  crownCm: number,
  seed: number,
) {
  const wood = new Pieces("w");
  const leaves = new Pieces("l");
  const half = crownCm / 2;
  const fork: P = [-8, heightCm * 0.36, 0];
  wood.limb([10, 0, 0], fork, 44, 30, MAT.bark);
  wood.add([10, 0, 0], [62, 16, 56], MAT.barkDark);
  const tips: [number, number, number][] = [
    [-0.86, 0.72, 0.12],
    [-0.45, 0.9, -0.45],
    [-0.3, 0.8, 0.55],
    [0.12, 0.93, 0.02],
    [0.5, 0.78, 0.45],
    [0.72, 0.68, -0.22],
    [0.3, 0.84, -0.62],
  ];
  const tones = [MAT.leafDark, MAT.leaf, MAT.leafMid] as const;
  tips.forEach(([fx, fy, fz], i) => {
    const end: P = [fx * half * 0.82, fy * heightCm - 30, fz * half * 0.82];
    const mid: P = [
      fork[0] + (end[0] - fork[0]) * 0.45,
      fork[1] + (end[1] - fork[1]) * 0.7,
      fork[2] + (end[2] - fork[2]) * 0.45,
    ];
    wood.limb(fork, mid, 22, 15, MAT.bark);
    wood.limb(mid, end, 15, 8, MAT.barkLight);
    const r = half * (0.3 + 0.12 * noise(i, seed, 1));
    clump(
      leaves,
      [end[0], end[1] + 18, end[2]],
      [r, heightCm * 0.08, r],
      tones,
      seed + i,
      80,
      27,
    );
  });
  return asset(name, wood, leaves);
}

/** Coastal palm: curved ringed trunk, fruit cluster and drooping pinnate fronds. */
export function palm(
  name: string,
  heightCm: number,
  crownCm: number,
  leanCm: number,
  seed: number,
) {
  const wood = new Pieces("w");
  const leaves = new Pieces("l");
  const trunkTop = heightCm * 0.86;
  const x = (t: number) => leanCm * t * t;
  const rings = Math.floor(trunkTop / 20);
  for (let i = 0; i < rings; i++) {
    const t = i / rings;
    const r = 30 - 12 * t + (i === 0 ? 12 : 0);
    wood.add(
      [x(t), i * 20, 0],
      [r, 21, r],
      i % 2 === 0 ? MAT.palmTrunk : MAT.palmTrunkDark,
    );
  }
  const crown: P = [x(1), trunkTop, 0];
  for (const [dx, dz] of [
    [-13, 8],
    [10, 12],
    [2, -12],
  ] as const)
    wood.add([crown[0] + dx, crown[1] - 16, dz], [20, 20, 20], MAT.coconut);
  const reach = crownCm / 2;
  const fronds = 9;
  for (let f = 0; f < fronds; f++) {
    const a = (f / fronds) * Math.PI * 2 + noise(f, seed, 1) * 0.35;
    const lift = heightCm * (f % 3 === 0 ? 0.19 : f % 3 === 1 ? 0.11 : 0.05);
    const length = reach * (0.86 + 0.2 * noise(f, seed, 2));
    const droop = lift * (f % 3 === 0 ? 1.3 : 2.1);
    const tone = [MAT.leaf, MAT.leafMid, MAT.leafLight][f % 3] as string;
    const at = (t: number): P => [
      crown[0] + Math.cos(a) * length * t,
      crown[1] + 8 + lift * 2 * t - droop * t * t * 1.6,
      crown[2] + Math.sin(a) * length * t,
    ];
    const steps = 16;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const p = at(t);
      leaves.add(p, [11, 7, 11], tone);
      // Leaflets on both sides, hanging lower toward the tip.
      const w = 62 * Math.sin(Math.PI * Math.min(0.92, t * 0.85 + 0.08));
      for (const side of [-1, 1])
        for (const k of [0.45, 0.95])
          leaves.add(
            [
              p[0] - Math.sin(a) * side * w * k,
              p[1] - w * k * k * 0.42 - 3,
              p[2] + Math.cos(a) * side * w * k,
            ],
            [15, 6, 15],
            k > 0.6 ? MAT.leafDark : tone,
          );
    }
  }
  leaves.add([crown[0], crown[1] - 2, 0], [34, 44, 34], MAT.leafMid);
  return asset(name, wood, leaves);
}

/** Settlement shade tree: a straight trunk under a full rounded crown. */
export function shadeTree(
  name: string,
  heightCm: number,
  crownCm: number,
  seed: number,
) {
  const wood = new Pieces("w");
  const leaves = new Pieces("l");
  const half = crownCm / 2;
  const fork: P = [0, heightCm * 0.34, 0];
  wood.limb([0, 0, 0], fork, 40, 30, MAT.barkDark);
  wood.add([0, 0, 0], [56, 14, 56], MAT.barkDark);
  const tones = [MAT.leafDark, "#456038", MAT.leafMid] as const;
  const centre = heightCm * 0.66;
  const ry = heightCm * 0.3;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    const end: P = [
      Math.cos(a) * half * 0.55,
      centre + (noise(i, seed, 1) - 0.5) * ry * 0.5,
      Math.sin(a) * half * 0.55,
    ];
    wood.limb(fork, end, 18, 9, MAT.bark);
    clump(
      leaves,
      [end[0], end[1] + 12, end[2]],
      [half * 0.46, ry * 0.55, half * 0.46],
      tones,
      seed + i,
      96,
      28,
    );
  }
  wood.limb(fork, [8, centre + ry * 0.4, -6], 20, 10, MAT.bark);
  clump(
    leaves,
    [6, centre + ry * 0.5, -4],
    [half * 0.62, ry * 0.5, half * 0.62],
    tones,
    seed + 9,
    140,
    30,
  );
  return asset(name, wood, leaves);
}
