// M0004 preview seed: asymmetric shape, a rotated composition, and contrast profiles. The expected
// pixel maps are independent analytic oracles (docs/milestones/seeds/M0004-preview.md): they are
// derived from the geometry by hand, never from the renderer.

// Beyond the planning seed's profiles: `dim` (partial ambient + light, world space) and `oblique`
// (nonuniform custom views at elevation 30, 8 px per unit) are added for partial-lighting and
// elevated-camera checks. The planning seed's profiles are unchanged.
export const R = "#C04020";
export const G = "#20A040";
export const B = "#2040C0";

export function previewSeed(): Record<string, string> {
  return {
    "library/shape.voxel": `material red
    color ${R}
material green
    color ${G}
material blue
    color ${B}
geometry asymmetric
    size 2 2 2
    density 1
    point red at 0 0 0
    point red at 1 0 0
    point green at 0 1 0
    point blue at 1 0 1
`,
    "preview.voxel": `import "library/shape.voxel" as s
rig_contract shape_contract
    bone root parent none
    anchor origin on root
rig shape_rig
    contract shape_contract
    bone root
        position 0 0 0
    anchor origin
        position 0 0 0
appearance shape_appearance
    rig shape_rig
    layer body
        priority 0
        part shape
            geometry s.asymmetric
            attach root
asset shape
    appearance shape_appearance
pose shifted
    contract shape_contract
    translate root 1 0 0
composition rotated_pair
    instance a
        asset shape
    instance b
        asset shape
        position 5 0 0
        rotation 0 180 0
`,
    "profiles.voxel": `production flat
    projection orthographic
    elevation 0
    directions 4
    pixels_per_unit 4
    fps 10
    depth_range -4 4
    channels
        color
        depth
production top
    projection orthographic
    elevation 90
    views
        overhead 0
        rotated 90
    pixels_per_unit 4
    fps 10
    depth_range -4 4
    channels
        color
production bottom
    projection orthographic
    elevation -90
    views
        below 0
    pixels_per_unit 4
    fps 10
    depth_range -4 4
    channels
        color
production world_lit
    projection orthographic
    elevation 0
    directions 4
    pixels_per_unit 4
    fps 10
    depth_range -4 4
    lighting_space world
    ambient 0
    light direction 0 0 1 intensity 1
    channels
        color
production asset_lit
    projection orthographic
    elevation 0
    directions 4
    pixels_per_unit 4
    fps 10
    depth_range -4 4
    lighting_space asset
    ambient 0
    light direction 0 0 1 intensity 1
    channels
        color
production camera_lit
    projection orthographic
    elevation 0
    directions 4
    pixels_per_unit 4
    fps 10
    depth_range -4 4
    lighting_space camera
    ambient 0
    light direction 0 0 1 intensity 1
    channels
        color
production dim
    projection orthographic
    elevation 0
    directions 4
    pixels_per_unit 4
    fps 10
    depth_range -4 4
    lighting_space world
    ambient 0.25
    light direction 0 0 1 intensity 0.5
    channels
        color
production many
    projection orthographic
    elevation 0
    directions 4
    pixels_per_unit 4
    fps 10
    depth_range -4 4
    lighting_space world
    ambient 0.1
    light direction 0 0 1 intensity 0.05
    light direction 0 0 1 intensity 0.05
    light direction 0 0 1 intensity 0.05
    light direction 0 0 1 intensity 0.05
    light direction 0 0 1 intensity 0.05
    light direction 0 0 1 intensity 0.05
    light direction 0 0 1 intensity 0.05
    light direction 0 0 1 intensity 0.05
    light direction 0 0 1 intensity 0.03
    light direction 0 0 -1 intensity 0.2
    channels
        color
production oblique
    projection orthographic
    elevation 30
    views
        iso 45
        quarter 30
    pixels_per_unit 8
    fps 10
    depth_range -4 4
    channels
        color
`,
  };
}

/** Entries every preview request uses: the asset document and the separate profile document. */
export const PREVIEW_ENTRIES = ["preview.voxel", "profiles.voxel"] as const;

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
