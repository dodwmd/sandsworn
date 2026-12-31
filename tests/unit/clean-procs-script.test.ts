import { spawn, spawnSync, type SpawnSyncReturns } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = resolve(HERE, "../../scripts/clean-procs.sh");
const FIXTURE = resolve(HERE, "fixtures/orphan.sh");
const dir = mkdtempSync(join(tmpdir(), "procs-"));
const started: number[] = [];
afterAll(() => {
  for (const pid of started) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // already stopped
    }
  }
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

const startOrphan = (cwd: string, name: string): number => {
  const pid = Number(spawnSync(FIXTURE, [cwd, name], { encoding: "utf8" }).stdout.trim());
  started.push(pid);
  return pid;
};

const clean = (...args: string[]): SpawnSyncReturns<string> =>
  spawnSync(SCRIPT, args, { encoding: "utf8" });

describe("scripts/clean-procs.sh", () => {
  it("lists a vitest worker and a smoke browser whose launcher exited, without stopping them", () => {
    const scope = join(dir, "list");
    const worker = startOrphan(scope, "node /x/vitest/dist/workers/forks.js");
    const browser = startOrphan(scope, "chromium --headless=new --user-data-dir=/tmp/ssw-test");
    const result = clean(scope);
    expect(result.stdout).toContain(`vitest-worker pid ${String(worker)},`);
    expect(result.stdout).toContain(`smoke-browser pid ${String(browser)},`);
    expect(result.stdout).toContain("clean-procs: 2 orphaned");
    expect(alive(worker) && alive(browser)).toBe(true);
  });

  it("ignores live workers, processes outside the directory and processes that only look similar", () => {
    const scope = join(dir, "scoped");
    startOrphan(join(dir, "elsewhere"), "node /x/vitest/dist/workers/forks.js");
    startOrphan(scope, "chromium --type=renderer --user-data-dir=/tmp/ssw-test");
    startOrphan(scope, "node vitest run");
    const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], {
      argv0: "node /x/vitest/dist/workers/forks.js",
      cwd: scope,
      stdio: "ignore",
    });
    started.push(child.pid ?? 0);
    expect(clean(scope).stdout).toBe("clean-procs: no orphaned smoke browsers or vitest workers\n");
  });

  it("stops the orphans in the directory with --yes", () => {
    const scope = join(dir, "stop");
    const worker = startOrphan(scope, "node /x/vitest/dist/workers/forks.js");
    const result = clean("--yes", scope);
    expect(result.stdout).toContain("clean-procs: stopped 1");
    expect(alive(worker)).toBe(false);
  });
});
