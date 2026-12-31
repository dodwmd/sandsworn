import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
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
const dir = mkdtempSync(join(tmpdir(), "dist-"));
const repo = join(dir, "repo");
const log = join(dir, "log");
const MAX_TMPDIR = 51;
const HASH_INPUTS = [
  "src/main.ts",
  "src/nested/deep.ts",
  "public/logo.svg",
  "public/nested/icon.png",
  "index.html",
  "vite.config.ts",
  "pnpm-lock.yaml",
  "tests/workerHeap.ts",
  "tsconfig.json",
  "package.json",
];

const writeExecutable = (path: string, body: string): void => {
  writeFileSync(path, `#!/usr/bin/env bash\n${body}\n`);
  chmodSync(path, 0o755);
};

const copyScript = (name: string): void => {
  copyFileSync(join(SCRIPTS, name), join(repo, "scripts", name));
  chmodSync(join(repo, "scripts", name), 0o755);
};

const stubScript = (name: string, body: string): void => {
  writeExecutable(join(repo, "scripts", name), body);
};

const logged = (): string[] =>
  existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").filter(Boolean) : [];

interface Outcome {
  status: number | null;
  stdout: string;
  stderr: string;
}

const run = (script: string, env: Record<string, string> = {}): Outcome => {
  const base: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${join(dir, "bin")}:${process.env.PATH ?? ""}`,
  };
  delete base.CI;
  delete base.TMPDIR;
  const result = spawnSync(join(repo, "scripts", script), [], {
    cwd: repo,
    env: { ...base, ...env },
    encoding: "utf8",
  });
  return { status: result.status, stdout: result.stdout.trim(), stderr: result.stderr };
};

const hashOf = (): string => run("source-hash.sh").stdout;

const buildDist = (stamp: string): void => {
  mkdirSync(join(repo, "dist"), { recursive: true });
  writeFileSync(join(repo, "dist/index.html"), "");
  writeFileSync(join(repo, "dist.source-hash"), `${stamp}\n`);
};

beforeEach(() => {
  rmSync(repo, { recursive: true, force: true });
  rmSync(log, { force: true });
  mkdirSync(join(repo, "scripts"), { recursive: true });
  mkdirSync(join(repo, "src"), { recursive: true });
  writeFileSync(join(repo, "src/main.ts"), "one");
  for (const path of HASH_INPUTS) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), "original");
  }
  for (const name of ["smoke.sh", "source-hash.sh", "bundle.sh", "build.sh", "ci.sh"]) {
    copyScript(name);
  }
  stubScript("run-marked.sh", '"$@"');
  stubScript("slot.sh", 'shift 2\n"$@"');
  stubScript("typecheck.sh", `echo typecheck >>${log}`);
  mkdirSync(join(dir, "bin"), { recursive: true });
  writeExecutable(join(dir, "bin/node"), `echo "node $*" >>${log}`);
  writeExecutable(
    join(dir, "bin/pnpm"),
    `echo "pnpm $*" >>${log}\n[[ "$*" != *"vite build"* ]] || { mkdir -p dist; : >dist/index.html; }`,
  );
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("source hash", () => {
  it("is a sha256 and ignores unrelated files", () => {
    const before = hashOf();
    expect(before).toMatch(/^[0-9a-f]{64}$/);
    writeFileSync(join(repo, "README.md"), "unrelated");
    expect(hashOf()).toBe(before);
  });

  it.each(HASH_INPUTS)("changes when %s changes", (path) => {
    const before = hashOf();
    writeFileSync(join(repo, path), "changed");
    expect(hashOf()).not.toBe(before);
  });

  it("changes when a file is added under src", () => {
    const before = hashOf();
    writeFileSync(join(repo, "src/added.ts"), "new");
    expect(hashOf()).not.toBe(before);
  });

  it("does not depend on the order find lists files in", () => {
    const before = hashOf();
    const reversed = join(dir, "reversed");
    mkdirSync(reversed, { recursive: true });
    writeExecutable(join(reversed, "find"), 'PATH="${PATH#*:}" find "$@" | LC_ALL=C sort -z -r');
    const result = run("source-hash.sh", {
      PATH: `${reversed}:${join(dir, "bin")}:${process.env.PATH ?? ""}`,
    });
    expect(result.stdout).toBe(before);
  });

  it("does not depend on the locale", () => {
    writeFileSync(join(repo, "src/B.ts"), "upper");
    writeFileSync(join(repo, "src/a.ts"), "lower");
    const before = hashOf();
    expect(run("source-hash.sh", { LC_ALL: "en_US.UTF-8" }).stdout).toBe(before);
  });
});

describe("bundle and build", () => {
  it("bundle runs vite only and stamps dist with the source hash", () => {
    expect(run("bundle.sh").status).toBe(0);
    expect(logged()).toEqual(["pnpm exec vite build"]);
    expect(readFileSync(join(repo, "dist.source-hash"), "utf8").trim()).toBe(hashOf());
  });

  it("leaves no stamp when the build fails, and the next smoke rebuilds", () => {
    expect(run("bundle.sh").status).toBe(0);
    writeExecutable(
      join(dir, "bin/pnpm"),
      `echo "pnpm $*" >>${log}\nmkdir -p dist; : >dist/index.html\nexit 1`,
    );
    expect(run("bundle.sh").status).not.toBe(0);
    expect(existsSync(join(repo, "dist.source-hash"))).toBe(false);
    rmSync(log, { force: true });
    expect(run("smoke.sh", { CI: "true" }).status).toBe(1);
    expect(logged()).toEqual([]);
    expect(run("smoke.sh").status).not.toBe(0);
    expect(logged()[0]).toBe("typecheck");
  });

  it("build typechecks once, then bundles", () => {
    expect(run("build.sh").status).toBe(0);
    expect(logged()).toEqual(["typecheck", "pnpm exec vite build"]);
  });
});

describe("smoke", () => {
  it("reuses a dist stamped with the current sources", () => {
    buildDist(hashOf());
    expect(run("smoke.sh").status).toBe(0);
    expect(logged()).toHaveLength(1);
    expect(logged()[0]).toMatch(/^node .*smoke\.ts$/);
  });

  it("rebuilds locally when dist is stale", () => {
    buildDist("old");
    expect(run("smoke.sh").status).toBe(0);
    expect(logged()[0]).toBe("typecheck");
  });

  it("rebuilds locally when dist is absent", () => {
    expect(run("smoke.sh").status).toBe(0);
    expect(logged()).toContain("pnpm exec vite build");
  });

  it("rebuilds locally when the stamp matches but dist/index.html is missing", () => {
    buildDist(hashOf());
    rmSync(join(repo, "dist/index.html"));
    expect(run("smoke.sh").status).toBe(0);
    expect(logged()).toContain("pnpm exec vite build");
    expect(run("smoke.sh", { CI: "true" }).status).toBe(0);
  });

  it("fails in CI when the stamp matches but dist/index.html is missing", () => {
    buildDist(hashOf());
    rmSync(join(repo, "dist/index.html"));
    expect(run("smoke.sh", { CI: "true" }).status).toBe(1);
    expect(logged()).toEqual([]);
  });

  it("fails in CI when dist is absent, without building", () => {
    const result = run("smoke.sh", { CI: "true" });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("dist");
    expect(logged()).toEqual([]);
  });

  it("fails in CI when dist is stale, without building", () => {
    buildDist("old");
    expect(run("smoke.sh", { CI: "true" }).status).not.toBe(0);
    expect(logged()).toEqual([]);
  });

  it("runs in CI on a dist stamped with the current sources", () => {
    buildDist(hashOf());
    expect(run("smoke.sh", { CI: "true" }).status).toBe(0);
  });

  it("refuses a TMPDIR longer than 51 characters before doing anything", () => {
    buildDist("old");
    const result = run("smoke.sh", { TMPDIR: "/".padEnd(MAX_TMPDIR + 1, "t") });
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/TMPDIR.*at most 51/);
    expect(logged()).toEqual([]);
  });

  it("accepts a TMPDIR of exactly 51 characters", () => {
    buildDist(hashOf());
    expect(run("smoke.sh", { TMPDIR: "/".padEnd(MAX_TMPDIR, "t") }).status).toBe(0);
  });
});

describe("ci", () => {
  it("runs quality, coverage, one bundle, then smoke", () => {
    for (const name of ["quality", "coverage", "smoke"]) {
      stubScript(`${name}.sh`, `echo ${name} >>${log}`);
    }
    stubScript("bundle.sh", `echo bundle >>${log}`);
    stubScript("build.sh", `echo build >>${log}`);
    expect(run("ci.sh").status).toBe(0);
    expect(logged()).toEqual(["quality", "coverage", "bundle", "smoke"]);
  });
});
