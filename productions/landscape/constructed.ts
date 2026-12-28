// Constructed terrain and elevation connections: ramp, natural stair, basalt retaining walls,
// terrace, building pad, road with verges and pedestrian paving. No markings, no traffic or
// traversal meaning. Centred footprints; +Z is the lower / front side.

import {
  model,
  physicalAsset,
  type RegionInput,
} from "ai-sprite-asset-bench/author";
import { component, frame, Mass, noise, support } from "./kit";

// ---- ascending connections -------------------------------------------------------------------

export interface AscentSpec {
  readonly name: string;
  readonly treads: number;
  readonly treadCm: number;
  readonly riseCm: number;
  readonly widthCm: number;
  readonly surface: "earth" | "gravel";
  readonly stoneRisers?: boolean;
}

/**
 * Solid treads ascending toward -Z. The first tread stands one rise above the lower datum y = 0;
 * the last one is at treads * rise. Stone kerbs edge both sides, flush with each tread.
 */
export function ascentAsset(spec: AscentSpec) {
  const run = spec.treads * spec.treadCm;
  const hz = run / 20;
  const hx = spec.widthCm / 20;
  const treads = new Mass();
  const edges = new Mass();
  const regions: RegionInput[] = [];
  for (let i = 0; i < spec.treads; i++) {
    const z1 = hz - (i * spec.treadCm) / 10;
    const z0 = z1 - spec.treadCm / 10;
    const top = ((i + 1) * spec.riseCm) / 10;
    for (let x = -hx; x < hx; x++)
      for (let z = z0; z < z1; z++) {
        const kerb = x < -hx + 2 || x >= hx - 2;
        for (let y = -5; y < top; y++) {
          const front = z === z1 - 1 && y >= top - spec.riseCm / 10;
          if (kerb)
            edges.set(
              x,
              y,
              z,
              "ledge",
              noise(Math.floor(z / 4), Math.floor(y / 2), x) > 0.5
                ? "masonry"
                : "masonryB",
            );
          else
            treads.set(
              x,
              y,
              z,
              y === top - 1 ? spec.surface : "soilFace",
              spec.stoneRisers && front ? "masonryC" : "soilFace",
            );
        }
      }
    regions.push(
      support(
        `tread_${i}`,
        -spec.widthCm / 2 + 20,
        spec.widthCm / 2 - 20,
        top * 10,
        z0 * 10,
        z1 * 10,
      ),
    );
  }
  return physicalAsset({
    key: spec.name,
    model: model({
      key: spec.name,
      children: [
        component(spec.name, "treads", treads.build("t")),
        component(spec.name, "kerbs", edges.build("k")),
      ],
      regions: [
        ...regions,
        frame("lower", [0, 0, run / 2]),
        frame("upper", [0, spec.treads * spec.riseCm, -run / 2]),
      ],
    }),
  });
}

// ---- retaining walls and terraces --------------------------------------------------------------

export interface TerraceSpec {
  readonly name: string;
  readonly widthCm: number;
  readonly depthCm: number;
  /** Retaining wall on the -X side as well as the +Z front. */
  readonly leftWall?: boolean;
  /** Retaining wall on the +X side. */
  readonly rightWall?: boolean;
}

/** Retained height, wall thickness and coping of every wall, cm. */
export const WALL = { height: 100, thickness: 40, cope: 10 } as const;

/**
 * A level pad 100 cm above its datum, retained by staggered basalt masonry on the front (and
 * optionally on sides) with a flush coping. The unwalled sides are cut faces meant to continue into
 * a neighbouring segment or bank.
 */
export function terraceAsset(spec: TerraceSpec) {
  const hx = spec.widthCm / 20;
  const hz = spec.depthCm / 20;
  const h = WALL.height / 10;
  const t = WALL.thickness / 10;
  const wall = new Mass();
  const fill = new Mass();
  const mortar: [number, number, number][] = [];
  const stone = (along: number, y: number, side: number) => {
    const course = Math.floor(y / 3);
    const length = 5;
    const shifted = along + 100 + (course % 2) * 2 + side;
    const id = Math.floor(shifted / length);
    const tone = noise(id, course, 71 + side);
    return {
      joint: shifted % length === 0,
      finish: tone > 0.66 ? "masonryC" : tone > 0.33 ? "masonry" : "masonryB",
    };
  };
  for (let x = -hx; x < hx; x++)
    for (let z = -hz; z < hz; z++) {
      const front = z >= hz - t;
      const left = Boolean(spec.leftWall) && x < -hx + t;
      const right = Boolean(spec.rightWall) && x >= hx - t;
      for (let y = -5; y < h; y++) {
        if (!front && !left && !right) {
          fill.set(x, y, z, y === h - 1 ? "gravel" : "soilFace", "soilFace");
          continue;
        }
        if (y === h - 1) {
          wall.set(x, y, z, "copestone", "copestone");
          continue;
        }
        const s = front ? stone(x, y + 5, 0) : stone(z, y + 5, left ? 1 : 3);
        wall.set(x, y, z, "masonry", s.finish);
        // Recess the vertical joints of the outermost cell by one cell.
        if (y >= 0 && s.joint) {
          if (front && z === hz - 1 && x > -hx + 1 && x < hx - 2)
            mortar.push([x, y, z]);
          if (left && x === -hx && z > -hz && z < hz - 2)
            mortar.push([x, y, z]);
          if (right && x === hx - 1 && z > -hz && z < hz - 2)
            mortar.push([x, y, z]);
        }
      }
    }
  for (const [x, y, z] of mortar) {
    wall.remove(x, y, z);
    const behind: [number, number, number] =
      z === hz - 1 ? [x, y, z - 1] : [x < 0 ? x + 1 : x - 1, y, z];
    wall.set(...behind, "masonry", "mortar");
  }
  const w2 = spec.widthCm / 2;
  const d2 = spec.depthCm / 2;
  const inner = [
    spec.leftWall ? -w2 + WALL.thickness : -w2,
    spec.rightWall ? w2 - WALL.thickness : w2,
  ] as const;
  return physicalAsset({
    key: spec.name,
    model: model({
      key: spec.name,
      children: [
        component(spec.name, "wall", wall.build("w")),
        component(spec.name, "fill", fill.build("f")),
      ],
      regions: [
        support("upper", inner[0], inner[1], WALL.height, -d2, d2 - 40),
        support("coping", -w2, w2, WALL.height, d2 - 40, d2),
        frame("lower_front", [0, 0, d2]),
        frame("upper_front", [0, WALL.height, d2]),
        frame("start", [-w2, WALL.height, d2]),
        frame("end", [w2, WALL.height, d2]),
        frame("back", [0, WALL.height, -d2]),
      ],
    }),
  });
}

// ---- flat constructed surfaces ---------------------------------------------------------------

/** A level compacted building pad with a paving edge course. */
export function padAsset(name: string, sizeCm: number) {
  const h = sizeCm / 20;
  const pad = new Mass();
  const edge = new Mass();
  for (let x = -h; x < h; x++)
    for (let z = -h; z < h; z++) {
      const rim = x < -h + 2 || x >= h - 2 || z < -h + 2 || z >= h - 2;
      for (let y = -5; y < 0; y++) {
        if (rim)
          edge.set(x, y, z, "paving", y === -1 ? "copestone" : "soilFace");
        else pad.set(x, y, z, "gravel", "soilFace");
      }
    }
  const s = sizeCm / 2;
  return physicalAsset({
    key: name,
    model: model({
      key: name,
      children: [
        component(name, "surface", pad.build("s")),
        component(name, "edge", edge.build("e")),
      ],
      regions: [
        support("pad", -s, s, 0, -s, s),
        frame("north", [0, 0, -s]),
        frame("south", [0, 0, s]),
        frame("west", [-s, 0, 0]),
        frame("east", [s, 0, 0]),
      ],
    }),
  });
}

export type Run = "ns" | "ew";

/**
 * A 400 cm road segment: 600 cm carriageway between 100 cm grass verges, uniform along its length
 * so that ends always match. `ns` runs along Z, `ew` along X.
 */
export function roadAsset(name: string, run: Run) {
  const road = new Mass();
  const verges = new Mass();
  for (let across = -40; across < 40; across++)
    for (let along = -20; along < 20; along++) {
      const [x, z] = run === "ns" ? [across, along] : [along, across];
      const verge = across < -30 || across >= 30;
      const wheel =
        (across >= -22 && across < -16) ||
        (across >= -10 && across < -4) ||
        (across >= 4 && across < 10) ||
        (across >= 16 && across < 22);
      for (let y = -5; y < 0; y++) {
        const top = y === -1;
        if (verge) verges.set(x, y, z, top ? "grass" : "soilFace", "soilFace");
        else
          road.set(
            x,
            y,
            z,
            top ? (wheel ? "wheel" : "asphalt") : "soilFace",
            top ? "asphalt" : "soilFace",
          );
      }
    }
  const face = (id: string, a0: number, a1: number) =>
    run === "ns"
      ? support(id, a0, a1, 0, -200, 200)
      : support(id, -200, 200, 0, a0, a1);
  return physicalAsset({
    key: name,
    model: model({
      key: name,
      children: [
        component(name, "carriageway", road.build("c")),
        component(name, "verges", verges.build("v")),
      ],
      regions: [
        face("carriageway", -300, 300),
        face(run === "ns" ? "verge_west" : "verge_north", -400, -300),
        face(run === "ns" ? "verge_east" : "verge_south", 300, 400),
        frame("start", run === "ns" ? [0, 0, -200] : [-200, 0, 0]),
        frame("end", run === "ns" ? [0, 0, 200] : [200, 0, 0]),
      ],
    }),
  });
}

/**
 * A 160 cm paved pedestrian surface with 80 x 40 cm paver joints, in a 200 cm square module with
 * 20 cm grass shoulders so that it fills the common ground grid.
 */
export function walkAsset(name: string, run: Run) {
  const slab = new Mass();
  const shoulders = new Mass();
  for (let across = -10; across < 10; across++)
    for (let along = -10; along < 10; along++) {
      const [x, z] = run === "ns" ? [across, along] : [along, across];
      if (across < -8 || across >= 8) {
        for (let y = -5; y < 0; y++)
          shoulders.set(
            x,
            y,
            z,
            y === -1 ? "grass" : "soilFace",
            y === -1 ? "grass" : "soilFace",
          );
        continue;
      }
      const course = Math.floor((across + 8) / 4);
      const joint = (along + 10 + (course % 2) * 4) % 8 === 0 || across === -8;
      for (let y = -5; y < 0; y++)
        slab.set(
          x,
          y,
          z,
          y === -1 ? (joint ? "joint" : "paving") : "soilFace",
          y === -1 ? "copestone" : "soilFace",
        );
    }
  return physicalAsset({
    key: name,
    model: model({
      key: name,
      children: [
        component(name, "paving", slab.build("p")),
        component(name, "shoulders", shoulders.build("s")),
      ],
      regions: [
        run === "ns"
          ? support("walk", -80, 80, 0, -100, 100)
          : support("walk", -100, 100, 0, -80, 80),
        frame("start", run === "ns" ? [0, 0, -100] : [-100, 0, 0]),
        frame("end", run === "ns" ? [0, 0, 100] : [100, 0, 0]),
      ],
    }),
  });
}
