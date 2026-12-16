// Which module's code created a definition. The source loader brackets every trusted module body
// with `enter`/`leave` (imports are evaluated before the bracket opens), so a definition belongs
// to the module whose top-level code built it, wherever it is later imported or re-exported.
// The record is the absolute file, turned into a stable logical locator only when bundling.

const ORIGIN = Symbol("ai-sprite-asset-bench.origin");

interface Tracker {
  readonly stack: string[];
  enter(file: string): void;
  leave(): void;
}

export const TRACKER = "__assetAuthoringSource";

const host = globalThis as unknown as Record<string, Tracker | undefined>;

export function tracker(): Tracker {
  let t = host[TRACKER];
  if (!t) {
    const stack: string[] = [];
    t = {
      stack,
      enter: (file) => void stack.push(file),
      leave: () => void stack.pop(),
    };
    host[TRACKER] = t;
  }
  return t;
}

/** Records the current module on a new definition (invisible to spread and JSON). */
export function tagOrigin(target: object): void {
  const file = host[TRACKER]?.stack.at(-1);
  if (file !== undefined)
    Object.defineProperty(target, ORIGIN, { value: file });
}

export const originOf = (definition: object): string | undefined =>
  (definition as { [ORIGIN]?: string })[ORIGIN];
