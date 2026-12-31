import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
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
  "src/a/b/c/deep.ts",
  "public/logo.svg",
  "public/a/b/c/deep.png",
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

const reversedFindPath = (): string => {
  const reversed = join(dir, "reversed");
  mkdirSync(reversed, { recursive: true });
  writeExecutable(join(reversed, "find"), 'PATH="${PATH#*:}" find "$@" | LC_ALL=C sort -z -r');
  return `${reversed}:${join(dir, "bin")}:${process.env.PATH ?? ""}`;
};

const orderOf = (locale: string): string =>
  spawnSync("sort", ["-z"], {
    input: "src/B.ts\0src/a.ts\0",
    env: { PATH: process.env.PATH ?? "", LC_ALL: locale },
    encoding: "utf8",
  }).stdout;

const collatingLocale = (): string | undefined => {
  const installed = spawnSync("locale", ["-a"], { encoding: "utf8" }).stdout.split("\n");
  return installed.find((name) => /utf-?8/i.test(name) && orderOf(name) !== orderOf("C"));
};

const addFile = (path: string): void => {
  mkdirSync(dirname(join(repo, path)), { recursive: true });
  writeFileSync(join(repo, path), "added");
};

interface HashProperty {
  name: string;
  mutate: () => void;
  env?: () => Record<string, string>;
  hashChanges: boolean;
}

const sameLengthEdits: HashProperty[] = HASH_INPUTS.map((path) => ({
  name: `same-length content change of ${path}`,
  mutate: () => writeFileSync(join(repo, path), "Original"),
  hashChanges: true,
}));

const HASH_PROPERTIES: HashProperty[] = [
  ...sameLengthEdits,
  { name: "file added under src", mutate: () => addFile("src/added.ts"), hashChanges: true },
  {
    name: "file added 4 levels under src",
    mutate: () => addFile("src/x/y/z/new.ts"),
    hashChanges: true,
  },
  {
    name: "file added 4 levels under public",
    mutate: () => addFile("public/x/y/z/new.png"),
    hashChanges: true,
  },
  {
    name: "mtime-only change",
    mutate: () => utimesSync(join(repo, "src/main.ts"), new Date(0), new Date(86_400_000)),
    hashChanges: false,
  },
  {
    name: "unrelated file outside the inputs",
    mutate: () => addFile("README.md"),
    hashChanges: false,
  },
  {
    name: "reversed find order",
    mutate: () => undefined,
    env: () => ({ PATH: reversedFindPath() }),
    hashChanges: false,
  },
];

describe("source hash", () => {
  it("is a sha256", () => {
    expect(hashOf()).toMatch(/^[0-9a-f]{64}$/);
  });

  it.each(HASH_PROPERTIES)("$name", ({ mutate, env, hashChanges }) => {
    const before = hashOf();
    mutate();
    const after = run("source-hash.sh", env?.()).stdout;
    if (hashChanges) expect(after).not.toBe(before);
    else expect(after).toBe(before);
  });

  it("is the same under a collating locale as under LC_ALL=C", (context) => {
    const locale = collatingLocale();
    if (locale === undefined) {
      console.warn(
        "SKIPPED locale hash test: no UTF-8 locale orders src/B.ts and src/a.ts differently from C",
      );
      context.skip();
      return;
    }
    expect(orderOf(locale)).not.toBe(orderOf("C"));
    writeFileSync(join(repo, "src/B.ts"), "upper");
    writeFileSync(join(repo, "src/a.ts"), "lower");
    const baseline = run("source-hash.sh", { LC_ALL: "C" }).stdout;
    expect(run("source-hash.sh", { LC_ALL: locale }).stdout).toBe(baseline);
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

  it("removes a leftover stamp temp file when the next build fails", () => {
    writeFileSync(join(repo, "dist.source-hash.tmp"), "interrupted");
    writeExecutable(join(dir, "bin/pnpm"), "exit 1");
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
