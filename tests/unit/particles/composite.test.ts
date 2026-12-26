import { describe, expect, test } from "bun:test";
import { eulerMatrix, type Vec3 } from "../../../src/domain/math";
import {
  composite,
  type OpaqueLayer,
  type ParticleBox,
} from "../../../src/particles/composite";
import { cameraBasis } from "../../../src/preview/camera";

const front = cameraBasis(0, 0);
const back = cameraBasis(180, 0);
const red: Vec3 = [1, 0, 0];
const blue: Vec3 = [0, 0, 1];

const cube = (
  id: string,
  z: number,
  color: Vec3,
  alpha = 0.5,
  rotation: Vec3 = [0, 0, 0],
  half: Vec3 = [0.1, 0.1, 0.1],
): ParticleBox => ({
  id,
  center: [0, 0, z],
  rotation: eulerMatrix(rotation),
  half,
  color,
  alpha,
  lights: [],
});

const render = (
  particles: ParticleBox[],
  basis = front,
  opaque?: OpaqueLayer,
) =>
  composite({
    particles,
    basis,
    pixelsPerUnit: 100,
    crop: { x: -20, y: -20, width: 40, height: 40 },
    ambient: 1,
    ...(opaque ? { opaque } : {}),
  });
const pixel = (data: Uint8ClampedArray, x = 0, y = 0) => {
  const i = ((y + 20) * 40 + (x + 20)) * 4;
  return [...data.subarray(i, i + 4)];
};
const near = (a: number[], b: number[]) =>
  a.forEach((v, i) => {
    expect(Math.abs(v - (b[i] as number))).toBeLessThanOrEqual(1);
  });

describe("compositing", () => {
  const two = [cube("a", 0.25, red), cube("b", -0.25, blue)];
  test("far to near in linear light, independent of input order", () => {
    near(pixel(render(two)), [213, 0, 156, 191]);
    near(pixel(render([...two].reverse())), [213, 0, 156, 191]);
    near(pixel(render(two, back)), [156, 0, 213, 191]);
  });
  test("a single particle counts once, whatever its size and tilt", () => {
    for (const p of [
      cube("a", 0, red, 128 / 255),
      cube("a", 0, red, 128 / 255, [20, 35, 0], [0.2, 0.2, 0.2]),
    ])
      expect(pixel(render([p]))[3]).toBe(128);
  });
  test("nothing visible is transparent black; opaque alpha wins", () => {
    expect(pixel(render([cube("a", 0, red, 0)]))).toEqual([0, 0, 0, 0]);
    near(
      pixel(render([cube("a", 0.25, red, 1), cube("b", -0.25, blue)])),
      [255, 0, 0, 255],
    );
  });
  test("opaque depth hides farther particles and wins ties", () => {
    const size = 10;
    const layer: OpaqueLayer = {
      rgba: new Uint8ClampedArray(size * size * 4).fill(0),
      width: size,
      height: size,
      offset: [-5, -5],
      depth: new Float64Array(size * size).fill(0.05),
    };
    for (let i = 0; i < size * size; i++)
      layer.rgba.set([0, 255, 0, 255], i * 4);
    near(pixel(render(two, front, layer)), [188, 188, 0, 255]);
    // outside the opaque surface both particles remain
    near(pixel(render(two, front, layer), 7, 0), [213, 0, 156, 191]);
    // a particle whose near face is exactly on the surface is hidden
    const touching = [cube("a", -0.05, red)];
    expect(pixel(render(touching, front, layer))).toEqual([0, 255, 0, 255]);
    expect(pixel(render([], front, layer))).toEqual([0, 255, 0, 255]);
  });
  test("crossing boxes are ordered per pixel, not by center", () => {
    const bar = (id: string, yaw: number, color: Vec3) =>
      cube(id, 0, color, 0.5, [0, yaw, 0], [0.25, 0.05, 0.025]);
    const data = render([bar("a", 35, red), bar("b", -35, blue)]);
    // +35 yaw tips +X away from the camera: blue is nearer on the right, red on the left
    const right = pixel(data, 10, 0);
    const left = pixel(data, -10, 0);
    expect(right[2]).toBeGreaterThan(right[0] as number);
    expect(left[0]).toBeGreaterThan(left[2] as number);
  });
});

describe("particles only: the opaque layer hides and contributes no color", () => {
  /** A green layer over the whole crop whose surface is `depth` toward the camera. */
  const wall = (depth: number): OpaqueLayer => {
    const rgba = new Uint8ClampedArray(40 * 40 * 4);
    for (let i = 0; i < rgba.length; i += 4) rgba.set([0, 255, 0, 255], i);
    return {
      rgba,
      width: 40,
      height: 40,
      offset: [-20, -20],
      depth: new Float64Array(40 * 40).fill(depth),
    };
  };
  const only = (particles: ParticleBox[], opaque: OpaqueLayer) =>
    composite({
      particles,
      basis: front,
      pixelsPerUnit: 100,
      crop: { x: -20, y: -20, width: 40, height: 40 },
      ambient: 1,
      opaque,
      particlesOnly: true,
    });
  const srgb = (v: number) =>
    Math.round(
      255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055),
    );
  // nearest faces at d = 0.35 (red) and -0.15 (blue)
  const two = [cube("a", 0.25, red, 0.5), cube("b", -0.25, blue, 0.25)];

  test("behind, between and in front of the opaque surface", () => {
    // both in front: blue, then red over it, in linear light over nothing
    const alpha = 0.5 + 0.25 * 0.5;
    const both = [
      srgb(0.5 / alpha),
      0,
      srgb((0.25 * 0.5) / alpha),
      Math.round(alpha * 255),
    ];
    expect(pixel(only(two, wall(-1)))).toEqual(both);
    expect(pixel(only([...two].reverse(), wall(-1)))).toEqual(both);
    expect(pixel(only(two, wall(0)))).toEqual([255, 0, 0, 128]);
    expect(only(two, wall(1)).every((v) => v === 0)).toBe(true);
  });

  test("the surface wins an exact tie; an opaque-only pixel stays empty", () => {
    const tied = [cube("a", 0, red)];
    const depth = 0.1;
    expect(only(tied, wall(depth)).every((v) => v === 0)).toBe(true);
    expect(pixel(only(tied, wall(depth - 1e-9)))).toEqual([255, 0, 0, 128]);
    // covered by the layer alone: no green anywhere
    const image = only(tied, wall(-1));
    expect(pixel(image, 15, 15)).toEqual([0, 0, 0, 0]);
    for (let i = 0; i < image.length; i += 4) expect(image[i + 1]).toBe(0);
  });

  test("the preview's compositing over the layer is unchanged", () => {
    const shown = render(two, front, wall(-1));
    expect(pixel(shown, 15, 15)).toEqual([0, 255, 0, 255]);
    expect(pixel(shown)[3]).toBe(255);
    expect(pixel(shown)[1]).toBeGreaterThan(0);
  });
});
