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
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createSandbox, writeExecutable } from "./support/scriptSandbox";

const SCRIPTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../scripts");
const MAX_TMPDIR = 51;
const callerTmpRoot = mkdtempSync(join("/tmp", "smoke-caller-"));
const LONG_CALLER_TMPDIR = join(callerTmpRoot, "x".repeat(60));
const SHORT_TMPDIR = join(callerTmpRoot, "t");
mkdirSync(LONG_CALLER_TMPDIR);
mkdirSync(SHORT_TMPDIR);
vi.stubEnv("TMPDIR", LONG_CALLER_TMPDIR);
const sandbox = createSandbox("dist-");
const { dir } = sandbox;
const repo = join(dir, "repo");
const log = join(dir, "log");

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
  const result = spawnSync(join(repo, "scripts", script), [], {
    cwd: repo,
    env: sandbox.env({ TMPDIR: SHORT_TMPDIR, ...env }),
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
  writeFileSync(join(repo, "src/main.ts"), "original");
  for (const name of ["smoke.sh", "source-hash.sh", "bundle.sh", "build.sh", "ci.sh"]) {
    copyScript(name);
  }
  stubScript("run-marked.sh", '"$@"');
  stubScript("slot.sh", 'shift 2\n"$@"');
  stubScript("typecheck.sh", `echo typecheck >>${log}`);
  writeExecutable(join(sandbox.bin, "node"), `echo "node $*" >>${log}`);
  writeExecutable(
    join(sandbox.bin, "pnpm"),
    `echo "pnpm $*" >>${log}\n[[ "$*" != *"vite build"* ]] || { mkdir -p dist; : >dist/index.html; }`,
  );
});

afterAll(() => {
  vi.unstubAllEnvs();
  sandbox.dispose();
  rmSync(callerTmpRoot, { recursive: true, force: true });
});

describe("hostile caller", () => {
  it("runs under a caller TMPDIR longer than smoke.sh accepts", () => {
    expect(LONG_CALLER_TMPDIR.length).toBeGreaterThan(MAX_TMPDIR);
    expect(dir.startsWith(LONG_CALLER_TMPDIR)).toBe(true);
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
      join(sandbox.bin, "pnpm"),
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

  it("removes a leftover stamp temp file when the next build fails", () => {
    writeFileSync(join(repo, "dist.source-hash.tmp"), "interrupted");
    writeExecutable(join(sandbox.bin, "pnpm"), "exit 1");
    expect(run("bundle.sh").status).not.toBe(0);
    expect(existsSync(join(repo, "dist.source-hash.tmp"))).toBe(false);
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
