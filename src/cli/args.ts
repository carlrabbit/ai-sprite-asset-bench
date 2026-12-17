// Minimal argument parsing: positionals plus --flag [value] (repeatable flags collect into lists).

export interface Parsed {
  readonly positional: string[];
  readonly flags: Map<string, string[]>;
}
const BOOLEAN = new Set([
  "replace",
  "any-orientation",
  "detail",
  "help",
  "sheet",
  "json",
  "check",
  "no-views",
  "animate",
  "overwrite",
  "static-inspection",
]);

export function parseArgs(argv: readonly string[]): Parsed {
  const positional: string[] = [];
  const flags = new Map<string, string[]>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] as string;
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      const name = (eq < 0 ? a.slice(2) : a.slice(2, eq)).trim();
      let value: string;
      if (eq >= 0) value = a.slice(eq + 1);
      else if (BOOLEAN.has(name)) value = "true";
      else {
        const next = argv[i + 1];
        if (next === undefined || next.startsWith("--"))
          throw new UsageError(`--${name} needs a value`);
        value = next;
        i++;
      }
      flags.set(name, [...(flags.get(name) ?? []), value]);
    } else positional.push(a);
  }
  return { positional, flags };
}
export class UsageError extends Error {}
export const one = (p: Parsed, name: string): string | undefined => {
  const v = p.flags.get(name);
  if (v && v.length > 1) throw new UsageError(`--${name} may be given once`);
  return v?.[0];
};
export const many = (p: Parsed, name: string): string[] =>
  p.flags.get(name) ?? [];
export const has = (p: Parsed, name: string): boolean => p.flags.has(name);
