import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

const SCRIPTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../scripts");
const dir = mkdtempSync(join(tmpdir(), "lint-cache-"));
const scripts = join(dir, "scripts");
const bin = join(dir, "bin");
const eslintArgs = join(dir, "eslint.args");
mkdirSync(scripts);
mkdirSync(bin);

const install = (path: string, body: string): void => {
  writeFileSync(path, `#!/usr/bin/env bash\n${body}\n`);
  chmodSync(path, 0o755);
};
for (const name of ["lint.sh", "quality.sh", "ci.sh"]) {
  copyFileSync(join(SCRIPTS, name), join(scripts, name));
  chmodSync(join(scripts, name), 0o755);
}
for (const name of ["coverage", "bundle", "smoke"]) install(join(scripts, `${name}.sh`), "true");
install(join(bin, "pnpm"), `printf '%s\\n' "$@" > ${eslintArgs}`);

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  rmSync(eslintArgs, { force: true });
});

const runScript = (script: string, extra: Record<string, string>): number | null =>
  spawnSync(join(scripts, script), {
    cwd: dir,
    encoding: "utf8",
    env: { PATH: `${bin}:${process.env.PATH ?? ""}`, HOME: dir, ...extra },
  }).status;

const eslintArgsSeen = (): string[] => readFileSync(eslintArgs, "utf8").trim().split("\n");

describe("lint cache switch", () => {
  it("keeps the cache by default", () => {
    expect(runScript("lint.sh", {})).toBe(0);
    expect(eslintArgsSeen()).toEqual([
      "exec",
      "eslint",
      "--max-warnings",
      "0",
      "--cache",
      "--cache-location",
      "node_modules/.cache/eslint",
      ".",
    ]);
  });

  it("keeps the cache when the switch is on", () => {
    expect(runScript("lint.sh", { SANDSWORN_LINT_CACHE: "on" })).toBe(0);
    expect(eslintArgsSeen()).toContain("--cache");
  });

  it("removes the cache when the switch is off and still lints the project", () => {
    expect(runScript("lint.sh", { SANDSWORN_LINT_CACHE: "off" })).toBe(0);
    expect(eslintArgsSeen()).toEqual(["exec", "eslint", "--max-warnings", "0", "."]);
  });

  it("lints cold through ci.sh and quality.sh", () => {
    expect(runScript("ci.sh", { SANDSWORN_QUALITY_STEPS: "lint" })).toBe(0);
    expect(eslintArgsSeen()).not.toContain("--cache");
  });

  it("ci.sh overrides a caller's SANDSWORN_LINT_CACHE=on", () => {
    const env = { SANDSWORN_QUALITY_STEPS: "lint", SANDSWORN_LINT_CACHE: "on" };
    expect(runScript("ci.sh", env)).toBe(0);
    expect(eslintArgsSeen()).not.toContain("--cache");
  });

  it("quality.sh alone keeps the cache for the inner loop", () => {
    expect(runScript("quality.sh", { SANDSWORN_QUALITY_STEPS: "lint" })).toBe(0);
    expect(eslintArgsSeen()).toContain("--cache");
  });
});
