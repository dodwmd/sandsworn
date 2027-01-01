import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const SCRIPTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../scripts");
const dir = mkdtempSync(join(tmpdir(), "tiers-"));
const repo = join(dir, "repo");
mkdirSync(join(repo, "scripts"), { recursive: true });
mkdirSync(join(repo, "tests/unit"), { recursive: true });
mkdirSync(join(repo, "tests/integration/deep"), { recursive: true });
mkdirSync(join(dir, "bin"));
for (const name of [
  "slow-tests.sh",
  "test-fast.sh",
  "test-slow.sh",
  "vitest-slot.sh",
  "vitest-workers.sh",
  "slot.sh",
]) {
  copyFileSync(join(SCRIPTS, name), join(repo, "scripts", name));
  chmodSync(join(repo, "scripts", name), 0o755);
}
writeFileSync(
  join(repo, "scripts/slow-tests.txt"),
  "# comment\n\ntests/integration/**\ntests/unit/heavy.test.ts\n",
);
for (const file of [
  "tests/unit/a.test.ts",
  "tests/unit/heavy.test.ts",
  "tests/integration/b.test.ts",
  "tests/integration/deep/c.test.ts",
  "tests/integration/helper.ts",
]) {
  writeFileSync(join(repo, file), "");
}
writeFileSync(join(dir, "bin/pnpm"), '#!/bin/sh\necho "$@"\n');
chmodSync(join(dir, "bin/pnpm"), 0o755);
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

const run = (script: string, args: string[] = []): string => {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${join(dir, "bin")}:${process.env.PATH ?? ""}`,
    XDG_RUNTIME_DIR: dir,
  };
  delete env.CI;
  return spawnSync(join(repo, "scripts", script), args, { cwd: repo, env, encoding: "utf8" })
    .stdout;
};

describe("slow tier list", () => {
  it("prints the globs without comments or blank lines", () => {
    expect(run("slow-tests.sh", ["globs"])).toBe(
      "tests/integration/**\ntests/unit/heavy.test.ts\n",
    );
  });

  it("expands the globs to existing test files only", () => {
    expect(
      run("slow-tests.sh", ["files"])
        .trim()
        .split("\n")
        .sort((a, b) => a.localeCompare(b)),
    ).toEqual([
      "tests/integration/b.test.ts",
      "tests/integration/deep/c.test.ts",
      "tests/unit/heavy.test.ts",
    ]);
  });
});

describe("test tiers", () => {
  it("test-fast excludes every slow glob in a vitest slot", () => {
    expect(run("test-fast.sh")).toMatch(
      /^exec vitest run --maxWorkers=\d+ --exclude tests\/integration\/\*\* --exclude tests\/unit\/heavy\.test\.ts\n$/,
    );
  });

  it("test-fast passes extra arguments on", () => {
    expect(run("test-fast.sh", ["--coverage"])).toMatch(/heavy\.test\.ts --coverage\n$/);
  });

  it("test-slow runs only the slow files", () => {
    const line = run("test-slow.sh");
    expect(line).toMatch(/^exec vitest run --maxWorkers=\d+ /);
    expect(line).toContain("tests/integration/deep/c.test.ts");
    expect(line).toContain("tests/unit/heavy.test.ts");
    expect(line).not.toContain("tests/unit/a.test.ts");
  });
});
