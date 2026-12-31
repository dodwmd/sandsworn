import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const SCRIPTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../scripts");
const dir = mkdtempSync(join(tmpdir(), "inner-loop-"));
const repo = join(dir, "repo");
mkdirSync(join(repo, "scripts"), { recursive: true });
mkdirSync(join(repo, "src"));
mkdirSync(join(dir, "bin"));
for (const name of [
  "changed-files.sh",
  "lint-changed.sh",
  "test-changed.sh",
  "watch.sh",
  "vitest-slot.sh",
  "slot.sh",
]) {
  copyFileSync(join(SCRIPTS, name), join(repo, "scripts", name));
  chmodSync(join(repo, "scripts", name), 0o755);
}
writeFileSync(join(dir, "bin/pnpm"), '#!/bin/sh\necho "$@"\n');
chmodSync(join(dir, "bin/pnpm"), 0o755);

writeFileSync(join(dir, "git.sh"), '#!/bin/sh\nexec git "$@"\n');
chmodSync(join(dir, "git.sh"), 0o755);

const git = (...args: string[]): string =>
  spawnSync(join(dir, "git.sh"), args, { cwd: repo, encoding: "utf8" }).stdout;

const run = (script: string): { out: string; status: number | null } => {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${join(dir, "bin")}:${process.env.PATH ?? ""}`,
    XDG_RUNTIME_DIR: dir,
  };
  delete env.CI;
  const result = spawnSync(join(repo, "scripts", script), [], { cwd: repo, env, encoding: "utf8" });
  return { out: result.stdout, status: result.status };
};

const workers = (): number => Math.max(1, Math.floor(availableParallelism() / 2));

beforeAll(() => {
  writeFileSync(join(repo, "src/old.ts"), "");
  writeFileSync(join(repo, "src/gone.ts"), "");
  writeFileSync(join(repo, "README.md"), "");
  git("init", "-q", "-b", "main");
  git("add", ".");
  git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "base");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("inner loop scripts", () => {
  it("lint-changed with no changes exits 0 with a message and does not lint", () => {
    const { out, status } = run("lint-changed.sh");
    expect(status).toBe(0);
    expect(out).toContain("no changed .ts files");
    expect(out).not.toContain("eslint");
  });

  it("test-changed takes a slot and runs against the merge-base", () => {
    const base = git("merge-base", "origin/main", "HEAD").trim();
    expect(run("test-changed.sh").out).toBe(
      `exec vitest run --maxWorkers=${String(workers())} --changed ${base} --passWithNoTests\n`,
    );
  });

  it("watch runs vitest in watch mode without a slot", () => {
    const base = git("merge-base", "origin/main", "HEAD").trim();
    expect(run("watch.sh").out).toBe(
      `exec vitest --changed ${base} --passWithNoTests --maxWorkers=${String(workers())}\n`,
    );
  });

  it("changes are only existing .ts files, edited or untracked", () => {
    writeFileSync(join(repo, "src/old.ts"), "x");
    writeFileSync(join(repo, "src/new.ts"), "");
    writeFileSync(join(repo, "README.md"), "x");
    git("rm", "-q", "-f", "src/gone.ts");
    expect(run("changed-files.sh").out).toBe("src/new.ts\nsrc/old.ts\n");
  });

  it("lint-changed runs eslint on the changed files only", () => {
    expect(run("lint-changed.sh").out).toBe("exec eslint src/new.ts src/old.ts\n");
  });
});
