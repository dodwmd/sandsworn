import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const SCRIPTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../scripts");
const dir = mkdtempSync(join(tmpdir(), "test-sh-"));
const repo = join(dir, "repo");
mkdirSync(join(repo, "scripts"), { recursive: true });
mkdirSync(join(repo, "tests/unit"), { recursive: true });
mkdirSync(join(dir, "bin"));
for (const name of ["test.sh", "vitest-slot.sh", "vitest-workers.sh", "slot.sh"]) {
  copyFileSync(join(SCRIPTS, name), join(repo, "scripts", name));
}
writeFileSync(join(repo, "tests/unit/a.test.ts"), "");
writeFileSync(join(repo, "tests/unit/b.test.ts"), "");
writeFileSync(join(repo, "package.json"), "{}");
writeFileSync(join(dir, "bin/pnpm"), '#!/bin/sh\necho "$@"\n');
chmodSync(join(dir, "bin/pnpm"), 0o755);
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

const vitestArgs = (args: string[]): string => {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${join(dir, "bin")}:${process.env.PATH ?? ""}`,
    XDG_RUNTIME_DIR: dir,
  };
  delete env.CI;
  return spawnSync(join(repo, "scripts/test.sh"), args, { cwd: repo, env, encoding: "utf8" })
    .stdout;
};

describe("scripts/test.sh", () => {
  it.each([
    [[]],
    [["tests"]],
    [["."]],
    [["tests/unit"]],
    [["-t", "src"]],
    [["--reporter", "dot"]],
    [["tests/unit/missing.ts"]],
    [["tests/unit/a.test.ts", "tests/unit"]],
    [["tests/unit/a.test.ts", "unknown"]],
    [["--diff", "package.json"]],
    [["-p", "package.json"]],
    [["package.json"]],
    [["tests/unit/a.test.ts", "package.json"]],
  ])("runs %j as a whole-suite run in a vitest slot", (args) => {
    expect(vitestArgs(args)).toMatch(/^exec vitest run --maxWorkers=\d+/);
  });

  it.each([
    [["tests/unit/a.test.ts"]],
    [["tests/unit/a.test.ts", "tests/unit/b.test.ts"]],
    [["tests/unit/*.test.ts"]],
    [["b.test.ts"]],
    [["-p", "x", "tests/unit/a.test.ts"]],
    [["-t", "x", "tests/unit/a.test.ts"]],
    [["--reporter", "dot", "--project", "unit", "tests/unit/a.test.ts"]],
  ])("runs %j directly, without a slot", (args) => {
    expect(vitestArgs(args)).toBe(`exec vitest run ${args.join(" ")}\n`);
  });
});
