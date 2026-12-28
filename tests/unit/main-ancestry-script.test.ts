import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const SCRIPT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../scripts/require-main-ancestry.sh",
);
const dir = mkdtempSync(join(tmpdir(), "ancestry-"));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function git(cwd: string, ...args: string[]): string {
  const identity = ["-c", "user.name=t", "-c", "user.email=t@example.invalid"];
  const result = spawnSync("/bin/sh", ["-c", 'exec git "$@"', "git", ...identity, ...args], {
    cwd,
    encoding: "utf8",
  });
  return result.stdout.trim();
}

function commit(cwd: string, file: string): string {
  writeFileSync(join(cwd, file), file);
  git(cwd, "add", file);
  git(cwd, "commit", "-q", "-m", file);
  return git(cwd, "rev-parse", "HEAD");
}

function cloneOfOrigin(name: string): { origin: string; work: string } {
  const origin = join(dir, `${name}-origin`);
  git(dir, "init", "-q", "-b", "main", origin);
  commit(origin, "base");
  const work = join(dir, `${name}-work`);
  git(dir, "clone", "-q", origin, work);
  return { origin, work };
}

function runCheck(work: string, sha: string): { status: number | null; stderr: string } {
  const env = { ...process.env, GITHUB_SHA: sha };
  const result = spawnSync(SCRIPT, [], { cwd: work, env, encoding: "utf8" });
  return { status: result.status, stderr: result.stderr };
}

describe("scripts/require-main-ancestry.sh", () => {
  it("accepts a commit that is on main", () => {
    const { work } = cloneOfOrigin("on-main");
    expect(runCheck(work, git(work, "rev-parse", "HEAD")).status).toBe(0);
  });

  it("accepts a commit that main has since moved past", () => {
    const { origin, work } = cloneOfOrigin("behind");
    const tagged = git(work, "rev-parse", "HEAD");
    commit(origin, "later");
    expect(runCheck(work, tagged).status).toBe(0);
  });

  it("fetches main before judging a commit that arrived after the clone", () => {
    const { origin, work } = cloneOfOrigin("fresh");
    const tagged = commit(origin, "fresh");
    expect(runCheck(work, tagged).status).toBe(0);
  });

  it("rejects a commit that is not on main", () => {
    const { work } = cloneOfOrigin("off-main");
    git(work, "checkout", "-q", "-b", "side");
    const side = commit(work, "side");
    const result = runCheck(work, side);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("not on main");
  });
});
