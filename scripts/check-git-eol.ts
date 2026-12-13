/**
 * AC-02: report (never change) the effective Git line-ending configuration and verify the
 * policy on representative tracked text: index = LF (normalized), working copy = CRLF on Windows.
 */
const run = async (...cmd: string[]) => {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
  const out = (await new Response(p.stdout).text()).trim();
  await p.exited;
  return out;
};

const autocrlf = await run(
  "git",
  "config",
  "--show-origin",
  "--get",
  "core.autocrlf",
);
const attributes = await Bun.file(".gitattributes").text();
const eol = (
  await run(
    "git",
    "ls-files",
    "--eol",
    "README.md",
    "package.json",
    "src/fixture/m0001_fixture.ts",
    "biome.json",
  )
)
  .split(/\r?\n/)
  .filter(Boolean);

console.log(`core.autocrlf (effective): ${autocrlf || "(unset)"}`);
console.log(
  `.gitattributes has "* text=auto": ${/^\* text=auto/m.test(attributes)}`,
);
for (const line of eol) console.log(line);

let problems = 0;
if (!/true$/.test(autocrlf)) {
  console.warn(
    "MISMATCH: core.autocrlf is not true (policy expects true on Windows). Not changed.",
  );
  problems++;
}
for (const line of eol) {
  // format: "i/lf    w/crlf  attr/text=auto eol=...   path"
  if (!/i\/(lf|none)\s+w\/crlf/.test(line)) {
    console.warn(`MISMATCH: unexpected index/worktree endings: ${line}`);
    problems++;
  }
}
process.exit(problems ? 1 : 0);
