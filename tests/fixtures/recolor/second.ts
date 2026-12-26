import { material } from "ai-sprite-asset-bench/author";
import { cloth as firstCloth } from "./first";
import { wall } from "./wall";

/** The same key and color as the first module's `cloth`: another material. */
export const cloth = material("cloth", "#FFFFFF", { recolorable: true });

export const twins = wall("twins", cloth, firstCloth);
export const shared_second = wall(
  "shared_second",
  "material.tintable_white",
  "#804020",
);
