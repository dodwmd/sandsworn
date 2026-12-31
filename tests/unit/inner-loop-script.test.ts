import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const SCRIPTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../scripts");
const SLOTS = "2";
const SCRIPT_NAMES = [
  "changed-files.sh",
  "lint-changed.sh",
  "test-changed.sh",
  "watch.sh",
  "vitest-slot.sh",
  "vitest-workers.sh",
  "slot.sh",
];

interface Fixture {
  dir: string;
  repo: string;
  fork: string;
  upstream: string;
}

let fx: Fixture;

const git = (...args: string[]): string =>
  spawnSync(join(fx.dir, "git.sh"), ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    cwd: fx.repo,
    encoding: "utf8",
  }).stdout.trim();

const write = (file: string, text = ""): void => {
  writeFileSync(join(fx.repo, file), text);
};

const installScripts = (repo: string, dir: string): void => {
  mkdirSync(join(repo, "scripts"), { recursive: true });
  for (const name of SCRIPT_NAMES) {
    copyFileSync(join(SCRIPTS, name), join(repo, "scripts", name));
    chmodSync(join(repo, "scripts", name), 0o755);
  }
  writeFileSync(join(dir, "git.sh"), '#!/bin/sh\nexec git "$@"\n');
  chmodSync(join(dir, "git.sh"), 0o755);
  mkdirSync(join(dir, "bin"));
  writeFileSync(join(dir, "bin/pnpm"), '#!/bin/sh\necho "$@"\n');
  chmodSync(join(dir, "bin/pnpm"), 0o755);
};

const buildHistory = (): void => {
  mkdirSync(join(fx.repo, "src"));
  write("src/old.ts");
  write("src/shared.ts");
  write("src/gone.ts");
  write("README.md");
  git("init", "-q", "-b", "main");
  git("add", ".");
  git("commit", "-q", "-m", "base");
  fx.fork = git("rev-parse", "HEAD");
  git("switch", "-q", "-c", "upstream");
  write("src/upstream.ts");
  write("src/shared.ts", "upstream");
  git("add", ".");
  git("commit", "-q", "-m", "upstream");
  fx.upstream = git("rev-parse", "HEAD");
  git("update-ref", "refs/remotes/origin/main", fx.upstream);
  git("switch", "-q", "-c", "feature", fx.fork);
  write("src/branch.ts");
  git("add", ".");
  git("commit", "-q", "-m", "branch");
};

const run = (script: string): { out: string; err: string; status: number | null } => {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${join(fx.dir, "bin")}:${process.env.PATH ?? ""}`,
    XDG_RUNTIME_DIR: fx.dir,
    SANDSWORN_VITEST_SLOTS: SLOTS,
  };
  delete env.CI;
  delete env.SANDSWORN_WATCH_SLOTS;
  const result = spawnSync(join(fx.repo, "scripts", script), [], {
    cwd: fx.repo,
    env,
    encoding: "utf8",
  });
  return { out: result.stdout, err: result.stderr, status: result.status };
};

const workers = (): number => Math.max(1, Math.floor(availableParallelism() / Number(SLOTS)));
const slotLock = (name: string): boolean =>
  existsSync(join(fx.dir, "sandsworn-slots", `${name}.1`));

beforeEach(() => {
  const dir = mkdtempSync(join(tmpdir(), "inner-loop-"));
  fx = { dir, repo: join(dir, "repo"), fork: "", upstream: "" };
  mkdirSync(fx.repo);
  installScripts(fx.repo, dir);
  buildHistory();
});

afterEach(() => {
  rmSync(fx.dir, { recursive: true, force: true });
});

describe("fixture", () => {
  it("has a fork point different from HEAD and origin/main", () => {
    const head = git("rev-parse", "HEAD");
    expect(git("merge-base", "origin/main", "HEAD")).toBe(fx.fork);
    expect(new Set([fx.fork, head, fx.upstream]).size).toBe(3);
  });
});

describe("test-changed", () => {
  it("runs against the fork point inside a vitest slot", () => {
    const { out } = run("test-changed.sh");
    expect(out).toBe(
      `exec vitest run --maxWorkers=${String(workers())} --changed ${fx.fork} --passWithNoTests\n`,
    );
    expect(slotLock("vitest")).toBe(true);
  });
});

describe("watch", () => {
  it("watches against the fork point inside a watch slot, not a vitest slot", () => {
    const { out } = run("watch.sh");
    expect(out).toBe(
      `exec vitest --changed ${fx.fork} --passWithNoTests --maxWorkers=${String(workers())}\n`,
    );
    expect(slotLock("watch")).toBe(true);
    expect(slotLock("vitest")).toBe(false);
  });
});

describe("changed-files", () => {
  it("lists branch commits and working tree changes, not upstream-only commits", () => {
    write("src/old.ts", "x");
    write("src/new.ts");
    write("src/ünï.ts");
    write("eslint.config.js");
    write("README.md", "x");
    git("rm", "-q", "-f", "src/gone.ts");
    expect(run("changed-files.sh").out).toBe(
      "eslint.config.js\nsrc/branch.ts\nsrc/new.ts\nsrc/old.ts\nsrc/ünï.ts\n",
    );
  });

  it("lists only the branch commit when the tree is clean", () => {
    expect(run("changed-files.sh").out).toBe("src/branch.ts\n");
  });
});

describe("lint-changed", () => {
  it("with no changes exits 0 with a message and does not lint", () => {
    git("reset", "-q", "--hard", fx.fork);
    const { out, status } = run("lint-changed.sh");
    expect(status).toBe(0);
    expect(out).toContain("no changed lintable files");
    expect(out).not.toContain("eslint");
  });

  it("runs eslint on the changed files only", () => {
    write("src/new.ts");
    expect(run("lint-changed.sh").out).toBe("exec eslint src/branch.ts src/new.ts\n");
  });
});

describe("without origin/main", () => {
  beforeEach(() => {
    git("update-ref", "-d", "refs/remotes/origin/main");
  });

  it.each(["changed-files.sh", "lint-changed.sh", "test-changed.sh", "watch.sh"])(
    "%s fails loudly and runs nothing",
    (script) => {
      const { out, err, status } = run(script);
      expect(status).not.toBe(0);
      expect(out).toBe("");
      expect(err).not.toBe("");
      expect(slotLock("vitest") || slotLock("watch")).toBe(false);
    },
  );
});
