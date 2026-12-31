import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = resolve(HERE, "../../scripts/run-target.sh");
const FIXTURE = resolve(HERE, "fixtures/memory-targets.sh");
const dir = mkdtempSync(join(tmpdir(), "run-target-"));
const SCOPES =
  !process.env.CI &&
  spawnSync("/bin/sh", ["-c", "systemd-run --user --scope --quiet true"], { stdio: "ignore" })
    .status === 0;

beforeAll(() => {
  const result = spawnSync(FIXTURE, [dir, SCRIPT], { encoding: "utf8" });
  expect(result.status, result.stderr).toBe(0);
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

const run = (target: string, vars: Record<string, string>): SpawnSyncReturns<string> => {
  const env: NodeJS.ProcessEnv = { ...process.env, SANDSWORN_MEMORY_MAX: "off" };
  delete env.NODE_OPTIONS;
  Object.assign(env, vars);
  return spawnSync(join(dir, "scripts/run-target.sh"), [target], { env, encoding: "utf8" });
};

describe("scripts/run-target.sh", () => {
  it("caps the heap of node processes and keeps the caller's own options after the cap", () => {
    expect(run("options", {}).stdout).toBe("--max-old-space-size=3072\n");
    expect(run("options", { NODE_OPTIONS: "--max-old-space-size=900" }).stdout).toBe(
      "--max-old-space-size=3072 --max-old-space-size=900\n",
    );
  });

  it("fails a target whose node process outgrows the heap cap", () => {
    const result = run("heap-hog", { SANDSWORN_NODE_HEAP_MB: "32" });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("heap out of memory");
  });

  it.skipIf(!SCOPES)("kills a target that outgrows the memory ceiling with typed arrays", () => {
    const result = run("buffer-hog", {
      SANDSWORN_NODE_HEAP_MB: "32",
      SANDSWORN_MEMORY_MAX: "256M",
    });
    expect(result.status).toBe(137);
    expect(result.stderr).toContain("make buffer-hog: killed at the 256M memory ceiling");
  });
});
