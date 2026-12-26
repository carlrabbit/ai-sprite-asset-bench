import { rm } from "node:fs/promises";
import type { GroupContext } from "../context";
import { ORIENTED_REVIEW_DIR } from "../review";
import type { GroupName } from "../selection";
import { appearance } from "./appearance";
import { articulation } from "./articulation";
import { authoring } from "./authoring";
import { cli } from "./cli";
import { compatibility } from "./compatibility";
import { composition } from "./composition";
import { continuity } from "./continuity";
import { example } from "./example";
import { geometry } from "./geometry";
import { lifecycle } from "./lifecycle";
import { motion } from "./motion";
import { oriented } from "./oriented";
import { orientedMotion } from "./oriented-motion";
import { orientedReference } from "./oriented-reference";
import { particles } from "./particles";
import { persistence } from "./persistence";
import { pose } from "./pose";
import { preview } from "./preview";
import { production } from "./production";
import { rig } from "./rig";
import { rotation } from "./rotation";
import { spatial } from "./spatial";
import { terrain } from "./terrain";

export const GROUPS: Record<GroupName, (ctx: GroupContext) => Promise<void>> = {
  geometry,
  rig,
  pose,
  appearance,
  composition,
  persistence,
  lifecycle,
  example,
  preview,
  cli,
  motion,
  production,
  authoring,
  articulation,
  rotation,
  particles,
  spatial,
  continuity,
  terrain,
  compatibility,
  oriented: async (ctx) => {
    // Productions refuse to replace existing files: start from an empty review folder.
    await rm(ORIENTED_REVIEW_DIR, { recursive: true, force: true });
    await oriented(ctx);
    await orientedMotion(ctx);
    await orientedReference(ctx);
  },
};
