import { describe, expect, test } from "bun:test";
import { cameraBasis } from "../../../src/preview/camera";
import {
  illumination,
  lightInWorld,
  linearToSrgb,
  type Rot3,
  shade,
  srgbToLinear,
} from "../../../src/preview/lighting";

const front = cameraBasis(0, 0);
const back = cameraBasis(180, 0);
const Z = { direction: [0, 0, 1] as const, intensity: 1 };
const turn180Y: Rot3 = [-1, 0, 0, 0, 1, 0, 0, 0, -1];

describe("light spaces", () => {
  test("world lights ignore view and instance orientation", () => {
    expect(lightInWorld("world", Z, back, turn180Y).direction).toEqual([
      0, 0, 1,
    ]);
    expect(lightInWorld("world", Z, front).direction).toEqual([0, 0, 1]);
  });
  test("camera lights follow the view: +Z is toward the camera", () => {
    expect(lightInWorld("camera", Z, front).direction).toEqual([0, 0, 1]);
    expect(lightInWorld("camera", Z, back).direction).toEqual([0, 0, -1]);
    expect(
      lightInWorld("camera", { direction: [1, 0, 0], intensity: 1 }, back)
        .direction,
    ).toEqual([-1, 0, 0]);
  });
  test("asset lights follow the evaluated instance root orientation", () => {
    expect(lightInWorld("asset", Z, front, turn180Y).direction).toEqual([
      0, 0, -1,
    ]);
    expect(lightInWorld("asset", Z, back).direction).toEqual([0, 0, 1]);
  });
  test("intensity is carried unchanged and vectors are normalized", () => {
    const w = lightInWorld(
      "world",
      { direction: [0, 3, 4], intensity: 0.5 },
      front,
    );
    expect(w.intensity).toBe(0.5);
    expect(Math.hypot(...w.direction)).toBeCloseTo(1, 12);
  });
});

describe("shading", () => {
  test("flat (factor 1) keeps authored sRGB exactly", () => {
    expect(shade([192, 64, 32], 1)).toEqual([192, 64, 32]);
    expect(illumination([0, 0, 1], [], 1)).toBe(1);
  });
  test("lambert: lit and back-facing faces", () => {
    const L = [{ direction: [0, 0, 1] as const, intensity: 1 }];
    expect(illumination([0, 0, 1], L, 0)).toBe(1);
    expect(illumination([0, 0, -1], L, 0)).toBe(0);
    expect(illumination([1, 0, 0], L, 0)).toBe(0);
    expect(illumination([0, 0, -1], L, 0.25)).toBe(0.25);
  });
  test("a fully lit face with zero ambient reproduces the authored color", () => {
    expect(shade([192, 64, 32], 1)).toEqual([192, 64, 32]);
    expect(shade([192, 64, 32], 0)).toEqual([0, 0, 0]);
  });
  test("half illumination is linear-light, not an sRGB multiply", () => {
    const [r] = shade([200, 0, 0], 0.5);
    expect(r).toBe(
      Math.round(linearToSrgb(srgbToLinear(200 / 255) * 0.5) * 255),
    );
    expect(r).toBeGreaterThan(100); // an sRGB multiply would give 100
  });
  test("results clamp to the displayable range", () => {
    expect(shade([200, 200, 200], 5)).toEqual([255, 255, 255]);
  });
  test("transfer functions round trip", () => {
    for (let c = 0; c <= 255; c += 5)
      expect(Math.round(linearToSrgb(srgbToLinear(c / 255)) * 255)).toBe(c);
  });
});
