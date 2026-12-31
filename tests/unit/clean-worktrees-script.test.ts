import { spawn, spawnSync, type ChildProcess, type SpawnSyncReturns } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = resolve(HERE, "../../scripts/clean-worktrees.sh");
const FIXTURE = resolve(HERE, "fixtures/worktree-repos.sh");
const dir = mkdtempSync(join(tmpdir(), "worktrees-"));
const repo = join(dir, "repo");
const trees = join(repo, ".claude/worktrees");

const clean = (...args: string[]): SpawnSyncReturns<string> =>
  spawnSync(join(repo, "scripts/clean-worktrees.sh"), args, { cwd: repo, encoding: "utf8" });

const ALL = [
  "merged",
  "open",
  "dirty",
  "local",
  "locked",
  "busy",
  "pr-branch",
  "touched",
  "recent",
];

const present = (): string[] => ALL.filter((name) => existsSync(join(trees, name)));

const branches = (): string =>
  spawnSync("/bin/sh", ["-c", "git for-each-ref --format='%(refname:short)' refs/heads/feat"], {
    cwd: repo,
    encoding: "utf8",
  }).stdout;

let resident: ChildProcess | undefined;

beforeAll(() => {
  const result = spawnSync(FIXTURE, [dir, SCRIPT], { encoding: "utf8" });
  expect(result.status, result.stderr).toBe(0);
  resident = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], {
    cwd: join(trees, "busy"),
    stdio: "ignore",
  });
});

afterAll(() => {
  resident?.kill("SIGKILL");
  rmSync(dir, { recursive: true, force: true });
});

describe("scripts/clean-worktrees.sh", () => {
  it("lists only worktrees and branches whose commits are already on GitHub", () => {
    const result = clean();
    expect(result.status).toBe(0);
    expect(result.stdout.split("\n").sort((a, b) => a.localeCompare(b))).toEqual([
      "",
      "clean-worktrees: would remove 1 worktrees and 1 branches; 8 worktrees kept; run 'make clean-worktrees ARGS=--yes' to remove them",
      "keep   .claude/worktrees/busy (detached): a process is running in it",
      "keep   .claude/worktrees/dirty (detached): uncommitted changes",
      "keep   .claude/worktrees/local (detached): commit is not on GitHub",
      "keep   .claude/worktrees/locked (detached): locked",
      "keep   .claude/worktrees/open (feat/open): an origin branch still contains it",
      "keep   .claude/worktrees/pr-branch (feat/pr2): uncommitted changes",
      "keep   .claude/worktrees/recent (detached): used in the last hour",
      "keep   .claude/worktrees/touched (detached): used in the last hour",
      expect.stringMatching(/^remove \.claude\/worktrees\/merged \(detached [0-9a-f]{7}\)$/),
      "remove branch feat/merged",
    ]);
    expect(present()).toEqual(ALL);
  });

  it("removes exactly what it listed with --yes", () => {
    expect(clean("--yes").stdout).toContain("clean-worktrees: removed 1 worktrees and 1 branches");
    expect(present()).toEqual(ALL.filter((name) => name !== "merged"));
    expect(branches()).toBe("feat/open\nfeat/pr2\n");
  });
});
