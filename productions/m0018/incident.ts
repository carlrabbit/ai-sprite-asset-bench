// Coordinated gondola tip and capped-bottle fall. Asset geometry and appearance remain library-owned.
import {
  animation,
  composition,
  generatedDefinitions,
  instance,
  jointRig,
  physicalAsset,
  rotate,
  translate,
  type Vec3,
} from "ai-sprite-asset-bench/author";
import { review } from "../motion_reference/profiles";

export { review };

const rig = (key: string) =>
  jointRig({ key, joints: [["root", null, [0, 0, 0]]] });
const gondolaRig = rig("m0018_gondola_rigid");
const bottleRig = rig("m0018_bottle_rigid");
export const { tippingGondola, fallingBottle } = generatedDefinitions(() => ({
  tippingGondola: physicalAsset({
    key: "m0018_tipping_gondola",
    model: "model.fixture.gondola",
    rig: gondolaRig,
  }),
  fallingBottle: physicalAsset({
    key: "m0018_falling_bottle",
    model: "model.container.bottle",
    rig: bottleRig,
  }),
}));
const rad = (a: number) => (a * Math.PI) / 180;
const rx = (v: Vec3, a: number): Vec3 => [
  v[0],
  v[1] * Math.cos(rad(a)) - v[2] * Math.sin(rad(a)),
  v[1] * Math.sin(rad(a)) + v[2] * Math.cos(rad(a)),
];
const plus = (a: Vec3, b: Vec3): Vec3 => [
  a[0] + b[0],
  a[1] + b[1],
  a[2] + b[2],
];
const minus = (a: Vec3, b: Vec3): Vec3 => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
const pivot: Vec3 = [0, 0, 0.9];
const angle = (t: number) =>
  90 *
  Math.max(0, Math.min(1, (t - 0.15) / 1)) ** 2 *
  (3 - 2 * Math.max(0, Math.min(1, (t - 0.15) / 1)));
const shelfAt = (v: Vec3, t: number) =>
  plus(pivot, rx(minus(v, pivot), angle(t)));
const gondolaTracks = [
  translate("root", [
    [0, [0, 0, 0]],
    ...Array.from({ length: 53 }, (_, i) => {
      const t = ((i + 1) * 2.2) / 53;
      const a = angle(t);
      return [
        t,
        [0, 0.9 * Math.sin(rad(a)), 0.9 * (1 - Math.cos(rad(a)))] as Vec3,
      ] as const;
    }),
  ]),
  rotate("root", [
    [0, [0, 0, 0]],
    ...Array.from({ length: 53 }, (_, i) => {
      const t = ((i + 1) * 2.2) / 53;
      return [t, [angle(t), 0, 0] as Vec3] as const;
    }),
  ]),
];
export const tip = animation({
  key: "gondola_tip",
  contract: gondolaRig.contract,
  duration: 2.2,
  loop: false,
  tracks: gondolaTracks,
});
export const releaseTime = 0.65;
// First supported-ground contact solved for the updated shelf-relative release point.
const impactAfterRelease = 0.3144103618;
export const impactTime = releaseTime + impactAfterRelease;
const c0 = shelfAt([0.5, 1.15, 1.0], releaseTime);
const center = (t: number): Vec3 => {
  if (t <= 0.45) return shelfAt([0.5, 1.11, 0.7 + (0.08 * t) / 0.45], t);
  if (t <= 0.53) {
    const u = (t - 0.45) / 0.08;
    return shelfAt([0.5, 1.11 + 0.04 * u, 0.78 + 0.03 * u], t);
  }
  if (t <= releaseTime) {
    const u = (t - 0.53) / (releaseTime - 0.53);
    return shelfAt([0.5, 1.15, 0.81 + 0.19 * u], t);
  }
  const d = t - releaseTime;
  if (d <= impactAfterRelease)
    return [c0[0], c0[1] - 0.5 * d - 4.905 * d * d, c0[2] + 2.8 * d];
  const q = d - impactAfterRelease;
  const impactY =
    c0[1] - 0.5 * impactAfterRelease - 4.905 * impactAfterRelease ** 2;
  return [
    c0[0],
    0.04 +
      (impactY - 0.04) * Math.exp(-5 * q) +
      0.035 * Math.exp(-6 * q) * Math.sin(12 * q) ** 2,
    c0[2] + 2.8 * impactAfterRelease + 0.22 * (1 - Math.exp(-5 * q)),
  ];
};
const impactAngle = 45 + 240 * impactAfterRelease;
const bottleAngle = (t: number) =>
  t <= releaseTime
    ? angle(t)
    : t < impactTime
      ? 45 + 240 * (t - releaseTime)
      : 90 + (impactAngle - 90) * Math.exp(-6 * (t - impactTime));
const bTrans = Array.from({ length: 133 }, (_, i) => {
  const t = (i * 2.2) / 132;
  const a = bottleAngle(t);
  return [t, minus(center(t), rx([0.04, 0.13, 0.04], a))] as const;
});
const bRot = Array.from({ length: 133 }, (_, i) => {
  const t = (i * 2.2) / 132;
  return [t, [bottleAngle(t), 0, 0] as Vec3] as const;
});
export const bottleFall = animation({
  key: "bottle_fall",
  contract: bottleRig.contract,
  duration: 2.2,
  loop: false,
  events: [
    { time: releaseTime, name: "release" },
    { time: impactTime, name: "impact" },
  ],
  tracks: [translate("root", bTrans), rotate("root", bRot)],
});
export const incident = composition({
  key: "m0018_gondola_incident",
  duration: 2.2,
  instances: [
    instance("gondola", tippingGondola, { play: { animation: tip, start: 0 } }),
    instance("bottle", fallingBottle, {
      play: { animation: bottleFall, start: 0 },
    }),
  ],
});
