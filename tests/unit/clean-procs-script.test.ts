import { spawn, spawnSync, type SpawnSyncReturns } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = resolve(HERE, "../../scripts/clean-procs.sh");
const FIXTURE = resolve(HERE, "fixtures/fake-procs.sh");
const dir = mkdtempSync(join(tmpdir(), "procs-"));
const repo = join(dir, "repo");
const trees = join(repo, ".claude/worktrees");
const started: number[] = [];

const stop = (pid: number): void => {
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    // already gone
  }
};

const statOf = (pid: string): string[] => {
  try {
    return (readFileSync(`/proc/${pid}/stat`, "utf8").split(") ")[1] ?? "").split(" ");
  } catch {
    return [];
  }
};

const pids = (): string[] => readdirSync("/proc").filter((name) => /^\d+$/.test(name));

const groupEmpty = (pgid: number): boolean =>
  !pids().some((pid) => statOf(pid)[2] === String(pgid));

const fakesLeft = (): number[] =>
  pids()
    .filter((pid) => {
      try {
        return readlinkSync(`/proc/${pid}/cwd`).startsWith(dir);
      } catch {
        return false;
      }
    })
    .map(Number);

const alive = (pid: number): boolean => {
  const [state = "Z"] = statOf(String(pid));
  return state !== "Z";
};

beforeAll(() => {
  mkdirSync(join(repo, "scripts"), { recursive: true });
  expect(spawnSync("/bin/sh", ["-c", `git init -q "${repo}"`]).status).toBe(0);
  copyFileSync(SCRIPT, join(repo, "scripts/clean-procs.sh"));
  expect(spawnSync(FIXTURE, [join(dir, "fakes"), dir, "setup"]).status).toBe(0);
});

afterAll(() => {
  [...started, ...fakesLeft()].forEach(stop);
  rmSync(dir, { recursive: true, force: true });
});

const start = async (cwd: string, kind: string): Promise<number> => {
  const fixture = spawn(FIXTURE, [join(dir, "fakes"), cwd, kind], {
    stdio: ["ignore", "pipe", "ignore"],
  });
  let out = "";
  fixture.stdout.on("data", (chunk: Buffer) => {
    out += chunk.toString();
  });
  await new Promise((done) => fixture.on("close", done));
  const [pid = 0, ...helpers] = out.split("\n").filter(Boolean).map(Number);
  started.push(pid, ...helpers);
  return pid;
};

const startAll = (cwd: string, kinds: string[]): Promise<number[]> =>
  Promise.all(kinds.map((kind) => start(cwd, kind)));

const NOTHING = "clean-procs: no orphaned smoke browsers or vitest workers\n";

const clean = (...args: string[]): SpawnSyncReturns<string> =>
  spawnSync(join(repo, "scripts/clean-procs.sh"), args, { encoding: "utf8" });

const listed = (result: SpawnSyncReturns<string>): string[] =>
  result.stdout
    .split("\n")
    .filter((line) => / pid \d+,/.test(line))
    .sort((a, b) => a.localeCompare(b));

describe("scripts/clean-procs.sh", () => {
  it("lists re-parented workers and browsers whose launcher and session are gone, without stopping them", async () => {
    const cwd = join(trees, "idle");
    const [worker = 0, browser = 0] = await startAll(cwd, ["worker-orphan", "browser-orphan"]);
    expect(listed(clean(cwd))).toEqual([
      `smoke-browser pid ${String(browser)}, cwd ${cwd}`,
      `vitest-worker pid ${String(worker)}, cwd ${cwd}`,
    ]);
    expect(alive(worker) && alive(browser)).toBe(true);
    [worker, browser].forEach(stop);
  });

  it.each([
    ["live launchers", "worker-live-launcher", "browser-live-launcher"],
    ["a live agent session and a renderer", "worker-agent-session", "browser-renderer"],
    ["processes that only look similar", "decoy-editor", "decoy-node-arg"],
  ])("keeps %s", async (_, first, second) => {
    const pids = await Promise.all([first, second].map((kind) => start(join(trees, kind), kind)));
    expect(clean("--yes", trees).stdout).toBe(NOTHING);
    expect(pids.every(alive)).toBe(true);
  });

  it("keeps orphans in the main checkout and in a worktree where another process works", async () => {
    const busy = join(trees, "busy");
    await Promise.all([
      start(busy, "browser-leader"),
      start(join(busy, "sub"), "decoy-editor"),
      start(repo, "worker-orphan"),
      start(join(dir, "elsewhere"), "worker-orphan"),
    ]);
    expect(clean("--yes", repo).stdout).toBe(NOTHING);
  });

  it("stops orphans with --yes, group leader or not, and removes the browser profile", async () => {
    const cwd = join(trees, "stop");
    const stopped = await startAll(cwd, ["worker-orphan", "browser-orphan", "browser-leader"]);
    expect(clean("--yes", cwd).stdout).toContain("clean-procs: stopped 3\n");
    expect(stopped.some(alive)).toBe(false);
    expect(groupEmpty(stopped[2] ?? 0)).toBe(true);
    expect(existsSync(join(dir, "fakes/profiles/ssw-AbC123"))).toBe(false);
  });
});
