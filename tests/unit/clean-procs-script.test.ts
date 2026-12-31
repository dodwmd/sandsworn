import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = resolve(HERE, "../../scripts/clean-procs.sh");
const FIXTURE = resolve(HERE, "fixtures/fake-procs.sh");
const dir = mkdtempSync(join(tmpdir(), "procs-"));
const started: number[] = [];

const stop = (pid: number): void => {
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    // already gone
  }
};

afterAll(() => {
  started.forEach(stop);
  rmSync(dir, { recursive: true, force: true });
});

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const start = (scope: string, kind: string): number => {
  const out = spawnSync(FIXTURE, [join(dir, "fakes"), scope, kind], { encoding: "utf8" });
  const pids = out.stdout.trim().split("\n").map(Number);
  started.push(...pids);
  return pids[0] ?? 0;
};

const clean = (...args: string[]): SpawnSyncReturns<string> =>
  spawnSync(SCRIPT, args, { encoding: "utf8" });

describe("scripts/clean-procs.sh", () => {
  it("lists only workers and browsers whose launcher is gone, without stopping them", () => {
    const scope = join(dir, "list");
    const worker = start(scope, "worker-orphan");
    const browser = start(scope, "browser-orphan");
    const result = clean(scope);
    expect(result.stdout).toBe(
      [
        `vitest-worker pid ${String(worker)}, cwd ${scope}`,
        `smoke-browser pid ${String(browser)}, cwd ${scope}`,
        "clean-procs: 2 orphaned; run 'make clean-procs ARGS=--yes' to stop them",
        "",
      ].join("\n"),
    );
    expect(alive(worker) && alive(browser)).toBe(true);
  });

  it("ignores live children, renderers, other directories and processes that only mention the paths", () => {
    const scope = join(dir, "ignored");
    start(join(dir, "elsewhere"), "worker-orphan");
    const kinds = ["worker-live", "browser-live", "browser-renderer", "decoy-editor"];
    const pids = [...kinds, "decoy-shell", "decoy-node-arg"].map((kind) => start(scope, kind));
    expect(clean("--yes", scope).stdout).toBe(
      "clean-procs: no orphaned smoke browsers or vitest workers\n",
    );
    expect(pids.every(alive)).toBe(true);
  });

  it("stops orphans with --yes, group leader or not, and removes the browser profile", () => {
    const scope = join(dir, "stop");
    const pids = ["worker-orphan", "browser-orphan", "browser-leader"].map((kind) =>
      start(scope, kind),
    );
    expect(clean("--yes", scope).stdout).toContain("clean-procs: stopped 3\n");
    expect(pids.some(alive)).toBe(false);
    expect(existsSync(join(dir, "fakes/profiles/ssw-AbC123"))).toBe(false);
  });
});
