// Demonstrates that a failing Bun test yields a nonzero CLI exit code.
const proc = Bun.spawn(["bun", "test", "tests/fixtures/failing.fixture.ts"], {
  stdout: "ignore",
  stderr: "ignore",
});
const code = await proc.exited;
if (code === 0) {
  console.error(
    "FAIL: failing fixture exited 0; failure propagation is broken",
  );
  process.exit(1);
}
console.log(
  `ok: failing fixture exited with code ${code} (nonzero as required)`,
);
