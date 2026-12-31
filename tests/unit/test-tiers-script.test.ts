import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const SCRIPTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../scripts");
const SCRIPT_NAMES = ["slow-tests.sh", "test-fast.sh", "test-slow.sh", "vitest-slot.sh", "slot.sh"];
const DEFAULT_LIST = "# comment\n\ntests/integration/**\ntests/unit/heavy.test.ts\n";
const DEFAULT_FILES = [
  "tests/unit/a.test.ts",
  "tests/unit/heavy.test.ts",
  "tests/integration/b.test.ts",
  "tests/integration/deep/c.test.ts",
  "tests/integration/helper.ts",
];
const dirs: string[] = [];

afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

interface Fixture {
  readonly dir: string;
  readonly repo: string;
}

const makeFixture = (list: string, files: readonly string[]): Fixture => {
  const dir = mkdtempSync(join(tmpdir(), "tiers-"));
  dirs.push(dir);
  const repo = join(dir, "repo");
  mkdirSync(join(repo, "scripts"), { recursive: true });
  mkdirSync(join(dir, "bin"));
  for (const name of SCRIPT_NAMES) {
    copyFileSync(join(SCRIPTS, name), join(repo, "scripts", name));
    chmodSync(join(repo, "scripts", name), 0o755);
  }
  writeFileSync(join(repo, "scripts/slow-tests.txt"), list);
  for (const file of files) {
    mkdirSync(dirname(join(repo, file)), { recursive: true });
    writeFileSync(join(repo, file), "");
  }
  writeFileSync(join(dir, "bin/pnpm"), '#!/bin/sh\necho "$@"\n');
  chmodSync(join(dir, "bin/pnpm"), 0o755);
  return { dir, repo };
};

const execute = (
  { dir, repo }: Fixture,
  script: string,
  args: string[] = [],
): SpawnSyncReturns<string> => {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${join(dir, "bin")}:${process.env.PATH ?? ""}`,
    XDG_RUNTIME_DIR: dir,
  };
  delete env.CI;
  return spawnSync(join(repo, "scripts", script), args, { cwd: repo, env, encoding: "utf8" });
};

const standard = (): Fixture => makeFixture(DEFAULT_LIST, DEFAULT_FILES);
const run = (script: string, args: string[] = []): string =>
  execute(standard(), script, args).stdout;
const sorted = (output: string): string[] =>
  output
    .trim()
    .split("\n")
    .sort((a, b) => a.localeCompare(b));

describe("slow tier list", () => {
  it("prints the globs without comments or blank lines", () => {
    expect(run("slow-tests.sh", ["globs"])).toBe(
      "tests/integration/**\ntests/unit/heavy.test.ts\n",
    );
  });

  it("expands the globs to existing test files only", () => {
    expect(sorted(run("slow-tests.sh", ["files"]))).toEqual([
      "tests/integration/b.test.ts",
      "tests/integration/deep/c.test.ts",
      "tests/unit/heavy.test.ts",
    ]);
  });

  it("includes test files whose names start with a dot", () => {
    const fixture = makeFixture(DEFAULT_LIST, [
      ...DEFAULT_FILES,
      "tests/integration/.hidden.test.ts",
      "tests/integration/.dir/inner.test.ts",
    ]);
    expect(sorted(execute(fixture, "slow-tests.sh", ["files"]).stdout)).toEqual([
      "tests/integration/.dir/inner.test.ts",
      "tests/integration/.hidden.test.ts",
      "tests/integration/b.test.ts",
      "tests/integration/deep/c.test.ts",
      "tests/unit/heavy.test.ts",
    ]);
  });

  it("fails and names a glob that matches no test file", () => {
    const fixture = makeFixture(`${DEFAULT_LIST}tests/unit/renamed.test.ts\n`, DEFAULT_FILES);
    const result = execute(fixture, "slow-tests.sh", ["files"]);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("tests/unit/renamed.test.ts");
  });
});

describe("test tiers", () => {
  it("test-fast excludes every slow glob in a vitest slot", () => {
    const fixture = standard();
    const result = execute(fixture, "test-fast.sh");
    expect(result.stdout).toMatch(
      /^exec vitest run --maxWorkers=\d+ --exclude tests\/integration\/\*\* --exclude tests\/unit\/heavy\.test\.ts\n$/,
    );
    expect(existsSync(join(fixture.dir, "sandsworn-slots/vitest.1"))).toBe(true);
  });

  it("test-fast passes extra arguments on", () => {
    expect(run("test-fast.sh", ["--coverage"])).toMatch(/heavy\.test\.ts --coverage\n$/);
  });

  it("test-slow runs only the slow files in a vitest slot", () => {
    const fixture = standard();
    const line = execute(fixture, "test-slow.sh").stdout;
    expect(line).toMatch(/^exec vitest run --maxWorkers=\d+ /);
    expect(line).toContain("tests/integration/deep/c.test.ts");
    expect(line).toContain("tests/unit/heavy.test.ts");
    expect(line).not.toContain("tests/unit/a.test.ts");
    expect(existsSync(join(fixture.dir, "sandsworn-slots/vitest.1"))).toBe(true);
  });

  it("test-slow fails instead of running the whole suite when the list is empty", () => {
    const result = execute(makeFixture("# nothing\n", DEFAULT_FILES), "test-slow.sh");
    expect(result.status).not.toBe(0);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("slow");
  });

  it("test-slow fails when a listed file no longer exists", () => {
    const fixture = makeFixture("tests/unit/gone.test.ts\n", DEFAULT_FILES);
    const result = execute(fixture, "test-slow.sh");
    expect(result.status).not.toBe(0);
    expect(result.stdout).toBe("");
  });
});
