import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createSandbox,
  installStub,
  writeExecutable,
  type Sandbox,
  type Stub,
} from "./support/scriptSandbox";

const SCRIPTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../scripts");
const DEFAULT_ARGS = [
  "exec",
  "eslint",
  "--max-warnings",
  "0",
  "--cache",
  "--cache-location",
  "node_modules/.cache/eslint",
  ".",
];
const COLD_ARGS = ["exec", "eslint", "--max-warnings", "0", "."];
const ESLINT_FAILED = 7;

let sandbox: Sandbox;
let pnpm: Stub;
let scripts: string;

beforeEach(() => {
  sandbox = createSandbox("lint-cache-");
  scripts = join(sandbox.dir, "scripts");
  mkdirSync(scripts);
  for (const name of ["lint.sh", "quality.sh", "ci.sh"]) {
    copyFileSync(join(SCRIPTS, name), join(scripts, name));
    chmodSync(join(scripts, name), 0o755);
  }
  for (const name of ["coverage", "bundle", "smoke"])
    writeExecutable(join(scripts, `${name}.sh`), "true");
  pnpm = installStub(sandbox, "pnpm");
});
afterEach(() => {
  sandbox.dispose();
});

const runScript = (
  script: string,
  extra: Record<string, string> = {},
  args: string[] = [],
): SpawnSyncReturns<string> =>
  spawnSync(join(scripts, script), args, {
    cwd: sandbox.dir,
    encoding: "utf8",
    env: sandbox.env(extra),
  });

const onlyCall = (): string[] => {
  expect(pnpm.calls()).toHaveLength(1);
  return pnpm.calls()[0];
};

describe("lint cache switch", () => {
  it("keeps the cache by default", () => {
    expect(runScript("lint.sh").status).toBe(0);
    expect(onlyCall()).toEqual(DEFAULT_ARGS);
  });

  it("keeps the cache when the switch is on", () => {
    expect(runScript("lint.sh", { SANDSWORN_LINT_CACHE: "on" }).status).toBe(0);
    expect(onlyCall()).toContain("--cache");
  });

  it("keeps the cache when the switch is set but empty", () => {
    expect(runScript("lint.sh", { SANDSWORN_LINT_CACHE: "" }).status).toBe(0);
    expect(onlyCall()).toEqual(DEFAULT_ARGS);
  });

  it("removes the cache when the switch is off and still lints the project", () => {
    expect(runScript("lint.sh", { SANDSWORN_LINT_CACHE: "off" }).status).toBe(0);
    expect(onlyCall()).toEqual(COLD_ARGS);
  });

  it.each(["OFF", "ON", "0", "false", "of", "offx", "onx", "on ", " off", "off "])(
    "rejects the switch value %s without linting",
    (value) => {
      const result = runScript("lint.sh", { SANDSWORN_LINT_CACHE: value });
      expect(result.status).toBe(2);
      expect(result.stderr).toBe(
        `lint: SANDSWORN_LINT_CACHE must be 'on' or 'off', got '${value}'\n`,
      );
      expect(pnpm.calls()).toEqual([]);
    },
  );

  it("passes extra arguments to eslint after the project path", () => {
    expect(runScript("lint.sh", {}, ["--fix", "src/a b.ts"]).status).toBe(0);
    expect(onlyCall()).toEqual([...DEFAULT_ARGS, "--fix", "src/a b.ts"]);
  });

  it("passes extra arguments on when the cache is off", () => {
    expect(runScript("lint.sh", { SANDSWORN_LINT_CACHE: "off" }, ["--quiet"]).status).toBe(0);
    expect(onlyCall()).toEqual([...COLD_ARGS, "--quiet"]);
  });

  it("lints cold through ci.sh and quality.sh", () => {
    expect(runScript("ci.sh", { SANDSWORN_QUALITY_STEPS: "lint" }).status).toBe(0);
    expect(onlyCall()).toEqual(COLD_ARGS);
    expect(pnpm.lastEnvironment().SANDSWORN_LINT_CACHE).toBe("off");
  });

  it("ci.sh overrides a caller's SANDSWORN_LINT_CACHE=on", () => {
    const env = { SANDSWORN_QUALITY_STEPS: "lint", SANDSWORN_LINT_CACHE: "on" };
    expect(runScript("ci.sh", env).status).toBe(0);
    expect(onlyCall()).not.toContain("--cache");
  });

  it("quality.sh alone keeps the cache for the inner loop", () => {
    expect(runScript("quality.sh", { SANDSWORN_QUALITY_STEPS: "lint" }).status).toBe(0);
    expect(onlyCall()).toContain("--cache");
  });
});

describe("a failing eslint fails the script that ran it", () => {
  beforeEach(() => {
    pnpm.exitWith(ESLINT_FAILED);
  });

  it.each<Record<string, string>>([{}, { SANDSWORN_LINT_CACHE: "off" }, { CI: "1" }])(
    "lint.sh passes the eslint status through (%j)",
    (env) => {
      expect(runScript("lint.sh", env).status).toBe(ESLINT_FAILED);
    },
  );

  it.each<Record<string, string>>([{}, { CI: "1" }])(
    "ci.sh fails and stops before coverage (%j)",
    (env) => {
      const coverage = installStub(sandbox, "coverage-ran");
      writeExecutable(join(scripts, "coverage.sh"), "coverage-ran");
      const result = runScript("ci.sh", { SANDSWORN_QUALITY_STEPS: "lint", ...env });
      expect(result.status).toBe(1);
      expect(coverage.calls()).toEqual([]);
    },
  );
});
