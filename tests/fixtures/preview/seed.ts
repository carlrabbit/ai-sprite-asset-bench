// M0004 preview seed: asymmetric shape, a rotated composition, and contrast profiles. The expected
// pixel maps are independent analytic oracles (docs/milestones/seeds/M0004-preview.md): they are
// derived from the geometry by hand, never from the renderer.

import {
  appearance,
  asset,
  bundleOf,
  composition,
  geometry,
  instance,
  layer,
  material,
  part,
  point,
  pose,
  production,
  rig,
  rigContract,
} from "../../../src/author/index";
import type { Bundle } from "../../../src/domain";

// Beyond the planning seed's profiles: `dim` (partial ambient + light, world space) and `oblique`
// (nonuniform custom views at elevation 30, 8 px per unit) are added for partial-lighting and
// elevated-camera checks. The planning seed's profiles are unchanged.
export const R = "#C04020";
export const G = "#20A040";
export const B = "#2040C0";

export function previewDefs() {
  const red = material("red", "#C04020");
  const green = material("green", "#20A040");
  const blue = material("blue", "#2040C0");
  const asymmetric = geometry({
    key: "asymmetric",
    size: [2, 2, 2],
    cellCm: 100,
    operations: [
      point(red, [0, 0, 0]),
      point(red, [1, 0, 0]),
      point(green, [0, 1, 0]),
      point(blue, [1, 0, 1]),
    ],
  });
  const shape_contract = rigContract({
    key: "shape_contract",
    bones: [{ name: "root", parent: null }],
    anchors: [{ name: "origin", bone: "root" }],
  });
  const shape_rig = rig({
    key: "shape_rig",
    contract: shape_contract,
    bones: [{ name: "root", position: [0, 0, 0] }],
    anchors: [{ name: "origin", position: [0, 0, 0] }],
  });
  const shape_appearance = appearance({
    key: "shape_appearance",
    rig: shape_rig,
    layers: [layer("body", 0, [part("shape", asymmetric, { attach: "root" })])],
  });
  const shape = asset({ key: "shape", appearance: shape_appearance });
  const shifted = pose({
    key: "shifted",
    contract: shape_contract,
    translations: [{ bone: "root", value: [1, 0, 0] }],
  });
  const rotated_pair = composition({
    key: "rotated_pair",
    instances: [
      instance("a", shape),
      instance("b", shape, { position: [5, 0, 0], rotation: [0, 180, 0] }),
    ],
  });
  const flat = production({
    key: "flat",
    elevation: 0,
    directions: 4,
    pixelsPerUnit: 4,
    fps: 10,
    depthRange: [-4, 4],
    channels: ["color", "depth"],
  });
  const top = production({
    key: "top",
    elevation: 90,
    views: [
      { name: "overhead", azimuth: 0 },
      { name: "rotated", azimuth: 90 },
    ],
    pixelsPerUnit: 4,
    fps: 10,
    depthRange: [-4, 4],
    channels: ["color"],
  });
  const bottom = production({
    key: "bottom",
    elevation: -90,
    views: [{ name: "below", azimuth: 0 }],
    pixelsPerUnit: 4,
    fps: 10,
    depthRange: [-4, 4],
    channels: ["color"],
  });
  const world_lit = production({
    key: "world_lit",
    elevation: 0,
    directions: 4,
    pixelsPerUnit: 4,
    fps: 10,
    depthRange: [-4, 4],
    lightingSpace: "world",
    ambient: 0,
    channels: ["color"],
    lights: [{ direction: [0, 0, 1], intensity: 1 }],
  });
  const asset_lit = production({
    key: "asset_lit",
    elevation: 0,
    directions: 4,
    pixelsPerUnit: 4,
    fps: 10,
    depthRange: [-4, 4],
    lightingSpace: "asset",
    ambient: 0,
    channels: ["color"],
    lights: [{ direction: [0, 0, 1], intensity: 1 }],
  });
  const camera_lit = production({
    key: "camera_lit",
    elevation: 0,
    directions: 4,
    pixelsPerUnit: 4,
    fps: 10,
    depthRange: [-4, 4],
    lightingSpace: "camera",
    ambient: 0,
    channels: ["color"],
    lights: [{ direction: [0, 0, 1], intensity: 1 }],
  });
  const dim = production({
    key: "dim",
    elevation: 0,
    directions: 4,
    pixelsPerUnit: 4,
    fps: 10,
    depthRange: [-4, 4],
    lightingSpace: "world",
    ambient: 0.25,
    channels: ["color"],
    lights: [{ direction: [0, 0, 1], intensity: 0.5 }],
  });
  const many = production({
    key: "many",
    elevation: 0,
    directions: 4,
    pixelsPerUnit: 4,
    fps: 10,
    depthRange: [-4, 4],
    lightingSpace: "world",
    ambient: 0.1,
    channels: ["color"],
    lights: [
      { direction: [0, 0, 1], intensity: 0.05 },
      { direction: [0, 0, 1], intensity: 0.05 },
      { direction: [0, 0, 1], intensity: 0.05 },
      { direction: [0, 0, 1], intensity: 0.05 },
      { direction: [0, 0, 1], intensity: 0.05 },
      { direction: [0, 0, 1], intensity: 0.05 },
      { direction: [0, 0, 1], intensity: 0.05 },
      { direction: [0, 0, 1], intensity: 0.05 },
      { direction: [0, 0, 1], intensity: 0.03 },
      { direction: [0, 0, -1], intensity: 0.2 },
    ],
  });
  const oblique = production({
    key: "oblique",
    elevation: 30,
    views: [
      { name: "iso", azimuth: 45 },
      { name: "quarter", azimuth: 30 },
    ],
    pixelsPerUnit: 8,
    fps: 10,
    depthRange: [-4, 4],
    channels: ["color"],
  });
  return [
    red,
    green,
    blue,
    asymmetric,
    shape_contract,
    shape_rig,
    shape_appearance,
    shape,
    shifted,
    rotated_pair,
    flat,
    top,
    bottom,
    world_lit,
    asset_lit,
    camera_lit,
    dim,
    many,
    oblique,
  ];
}
export const previewSeed = (): Bundle => bundleOf("preview.ts", previewDefs());

/** 4x4-pixel blocks at 4 pixels per unit; '.' is transparent. Rows top to bottom. */
export interface BlockMap {
  readonly rows: readonly string[];
  /** Integer top-left offset of the 8x8 crop relative to the projected origin. */
  readonly offset: readonly [number, number];
}
/** K: a covered pixel of zero illumination (black, alpha 255). */
export const BLOCK_COLORS: Record<string, string> = { R, G, B, K: "#000000" };

/** Independent expected maps from the seed document (profile/view -> block map). */
export const FLAT_MAPS: Record<string, BlockMap> = {
  "flat/front": { rows: ["G.", "RB"], offset: [0, -8] },
  "flat/left": { rows: [".G", "BR"], offset: [-8, -8] },
  "flat/back": { rows: [".G", "RR"], offset: [-8, -8] },
  "flat/right": { rows: ["G.", "RB"], offset: [0, -8] },
  "top/overhead": { rows: ["GR", ".B"], offset: [0, 0] },
  "top/rotated": { rows: [".G", "BR"], offset: [-8, 0] },
  "bottom/below": { rows: [".B", "RR"], offset: [0, -8] },
};

/** The occupied unit cells of the asymmetric geometry (material letter, min corner). */
export const CELLS: readonly {
  m: string;
  at: readonly [number, number, number];
}[] = [
  { m: "R", at: [0, 0, 0] },
  { m: "R", at: [1, 0, 0] },
  { m: "G", at: [0, 1, 0] },
  { m: "B", at: [1, 0, 1] },
];

/** All corners of every occupied cell, translated by `shift` (physical units). */
export function cellCorners(
  shift: readonly [number, number, number] = [0, 0, 0],
): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const c of CELLS)
    for (const dx of [0, 1])
      for (const dy of [0, 1])
        for (const dz of [0, 1])
          out.push([
            c.at[0] + dx + shift[0],
            c.at[1] + dy + shift[1],
            c.at[2] + dz + shift[2],
          ]);
  return out;
}
