// Child-process side of a managed job: the CLI's own selection code, answered with data only (the
// realize arguments and a summary of what was authored).

import { AuthoringError } from "../authoring/types";
import { one, parseArgs, UsageError } from "./args";
import { OperationError } from "./channel";
import {
  isParticle,
  type ParticleSelection,
  particleSelection,
} from "./particles";
import {
  authoredSummary,
  checkProfile,
  loadReg,
  realizeRequest,
  select,
} from "./select";
import { MARK } from "./worker";

export interface EvaluationRequest {
  /** The command's arguments (without the command name). */
  readonly args: readonly string[];
  readonly cwd: string;
  readonly repoRoot: string;
  /** The managed command the selection serves. */
  readonly command?: string;
}

export type Evaluation =
  | { readonly ok: true; readonly particles: ParticleSelection }
  | {
      readonly ok: true;
      readonly realize: ReturnType<typeof realizeRequest>;
      readonly authored?: unknown;
      /** The authored asset's generated production profile, when the target is one asset. */
      readonly defaultProfile?: string;
    }
  | {
      readonly ok: false;
      readonly code: string;
      readonly message: string;
      readonly path?: string;
      readonly details?: unknown;
    };

async function evaluate(request: EvaluationRequest): Promise<Evaluation> {
  const p = parseArgs(request.args);
  if (isParticle(p))
    return { ok: true, particles: await particleSelection(request, p) };
  const reg = await loadReg(request, p);
  const chosen = select(request, p, reg);
  const authored = authoredSummary(chosen);
  const realize = realizeRequest(chosen, p);
  const profile = one(p, "profile");
  if (profile !== undefined)
    checkProfile(
      realize.bundle,
      profile,
      request.command === "preview" ? "preview" : "produce",
    );
  return {
    ok: true,
    realize,
    ...(authored ? { authored } : {}),
    ...(chosen.authored
      ? { defaultProfile: chosen.authored.lowered.profile }
      : {}),
  };
}

if (import.meta.main) {
  const { request, nonce } = JSON.parse(await Bun.stdin.text()) as {
    request: EvaluationRequest;
    nonce: string;
  };
  // Source code may print; only the marked line is the answer.
  console.log = console.info = console.debug = console.error;
  let result: Evaluation;
  try {
    result = await evaluate(request);
  } catch (e) {
    result = {
      ok: false,
      code:
        e instanceof AuthoringError || e instanceof OperationError
          ? e.code
          : e instanceof UsageError
            ? "usage"
            : "source.evaluation",
      message: (e as Error).message,
      ...(e instanceof AuthoringError && e.path ? { path: e.path } : {}),
      ...(e instanceof AuthoringError && e.details !== undefined
        ? { details: e.details }
        : {}),
    };
  }
  let answer: string;
  try {
    answer = JSON.stringify(result);
  } catch (e) {
    answer = JSON.stringify({
      ok: false,
      code: "source.output-limit",
      message: `the evaluated declarations cannot be serialized into one result: ${(e as Error).message}`,
    });
  }
  await Bun.write(Bun.stdout, `\n${MARK}${nonce}:${answer}\n`);
  process.exit(0);
}
