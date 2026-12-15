import type { GroupContext } from "../context";
import type { GroupName } from "../selection";
import { appearance } from "./appearance";
import { composition } from "./composition";
import { example } from "./example";
import { geometry } from "./geometry";
import { lifecycle } from "./lifecycle";
import { mcp } from "./mcp";
import { motion } from "./motion";
import { persistence } from "./persistence";
import { pose } from "./pose";
import { preview } from "./preview";
import { production } from "./production";
import { rig } from "./rig";
import { surfaceDetailSpike } from "./surface-detail-spike";
import { surfaceDetailViewport } from "./surface-detail-viewport";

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
  mcp,
  motion,
  production,
  "surface-detail-spike": surfaceDetailSpike,
  "surface-detail-viewport": surfaceDetailViewport,
};
