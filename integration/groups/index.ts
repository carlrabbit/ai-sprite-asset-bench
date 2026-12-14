import type { GroupContext } from "../context";
import type { GroupName } from "../selection";
import { appearance } from "./appearance";
import { composition } from "./composition";
import { example } from "./example";
import { geometry } from "./geometry";
import { lifecycle } from "./lifecycle";
import { persistence } from "./persistence";
import { pose } from "./pose";
import { rig } from "./rig";

export const GROUPS: Record<GroupName, (ctx: GroupContext) => Promise<void>> = {
  geometry,
  rig,
  pose,
  appearance,
  composition,
  persistence,
  lifecycle,
  example,
};
