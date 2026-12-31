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
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const SCRIPTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../scripts");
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

const contentOf = (file: string): string =>
  Array.from({ length: 30 }, (_, line) => `${file} line ${String(line)}`).join("\n") + "\n";

const write = (file: string, text = contentOf(file)): void => {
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
  write("src/shared.ts", "upstream\n");
  git("add", ".");
  git("commit", "-q", "-m", "upstream");
  fx.upstream = git("rev-parse", "HEAD");
  git("update-ref", "refs/remotes/origin/main", fx.upstream);
  git("switch", "-q", "-c", "feature", fx.fork);
  write("src/branch.ts");
  git("add", ".");
  git("commit", "-q", "-m", "branch");
};

interface Settings {
  SANDSWORN_VITEST_SLOTS?: string;
  SANDSWORN_WATCH_SLOTS?: string;
  SANDSWORN_SLOT_WAIT_S?: string;
  CI?: string;
}

interface Options {
  env?: Settings;
  args?: string[];
  hold?: string[];
}

interface Result {
  out: string;
  err: string;
  status: number | null;
}

const NON_DEFAULTS: Settings = {
  SANDSWORN_VITEST_SLOTS: "3",
  SANDSWORN_WATCH_SLOTS: "2",
  SANDSWORN_SLOT_WAIT_S: "0",
};
const SETTING_NAMES = [
  "SANDSWORN_VITEST_SLOTS",
  "SANDSWORN_WATCH_SLOTS",
  "SANDSWORN_SLOT_WAIT_S",
  "CI",
] as const;
const HOLD_THEN_RUN =
  'for name in $HELD; do exec {fd}<>"$XDG_RUNTIME_DIR/sandsworn-slots/$name"; flock -n "$fd" || exit 99; done; exec "$@"';

const buildEnv = (settings: Settings): NodeJS.ProcessEnv => {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${join(fx.dir, "bin")}:${process.env.PATH ?? ""}`,
    XDG_RUNTIME_DIR: fx.dir,
  };
  for (const name of SETTING_NAMES) {
    const value = name in settings ? settings[name] : NON_DEFAULTS[name];
    if (value === undefined) delete env[name];
    else env[name] = value;
  }
  env.HELD = "";
  return env;
};

const run = (script: string, options: Options = {}): Result => {
  const env = buildEnv(options.env ?? {});
  env.HELD = (options.hold ?? []).join(" ");
  mkdirSync(join(fx.dir, "sandsworn-slots"), { recursive: true });
  const result = spawnSync(
    "bash",
    ["-c", HOLD_THEN_RUN, "_", join(fx.repo, "scripts", script), ...(options.args ?? [])],
    { cwd: fx.repo, env, encoding: "utf8" },
  );
  return { out: result.stdout, err: result.stderr, status: result.status };
};

const cpus = (): number => Number(spawnSync("nproc", { encoding: "utf8" }).stdout.trim());
const share = (slots: number): number => Math.max(1, Math.floor(cpus() / slots));
const lockText = (name: string): string => {
  const file = join(fx.dir, "sandsworn-slots", name);
  return existsSync(file) ? readFileSync(file, "utf8") : "";
};
const slotTaken = (name: string): boolean => lockText(name).startsWith("pid ");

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

  it("uses non-default values for every setting the scripts read", () => {
    expect(NON_DEFAULTS.SANDSWORN_VITEST_SLOTS).not.toBe("2");
    expect(NON_DEFAULTS.SANDSWORN_WATCH_SLOTS).not.toBe("1");
    expect(NON_DEFAULTS.SANDSWORN_SLOT_WAIT_S).not.toBe("3600");
  });
});

describe("vitest-workers", () => {
  const workersFor = (slots: string | undefined): string =>
    run("vitest-workers.sh", { env: { SANDSWORN_VITEST_SLOTS: slots } }).out.trim();

  it("splits the CPUs by SANDSWORN_VITEST_SLOTS", () => {
    expect(workersFor("1")).toBe(String(cpus()));
    expect(workersFor("3")).toBe(String(share(3)));
  });

  it("defaults to two slots when unset or empty", () => {
    expect(workersFor(undefined)).toBe(String(share(2)));
    expect(workersFor("")).toBe(String(share(2)));
  });

  it.each(["0", "abc", "-3", "2.5", "07", "99999999999999999999", String(1e6)])(
    "falls back to one worker for %s",
    (value) => {
      expect(workersFor(value)).toBe("1");
    },
  );
});

describe("test-changed", () => {
  it("runs against the fork point inside a vitest slot", () => {
    const { out } = run("test-changed.sh");
    expect(out).toBe(
      `exec vitest run --maxWorkers=${String(share(3))} --changed ${fx.fork} --passWithNoTests\n`,
    );
    expect(slotTaken("vitest.1")).toBe(true);
    expect(slotTaken("watch.1")).toBe(false);
  });

  it("passes extra arguments on", () => {
    const { out } = run("test-changed.sh", { args: ["tests/unit/x.test.ts"] });
    expect(out).toBe(
      `exec vitest run --maxWorkers=${String(share(3))} --changed ${fx.fork} --passWithNoTests tests/unit/x.test.ts\n`,
    );
  });

  it("runs without a slot or worker cap in CI", () => {
    const { out } = run("test-changed.sh", { env: { CI: "1" } });
    expect(out).toBe(`exec vitest run --changed ${fx.fork} --passWithNoTests\n`);
    expect(slotTaken("vitest.1")).toBe(false);
  });
});

describe("watch", () => {
  const watched = (extra = ""): string =>
    `exec vitest --changed ${fx.fork} --passWithNoTests --maxWorkers=${String(share(3))}${extra}\n`;

  it("watches against the fork point inside a watch slot, not a vitest slot", () => {
    const { out } = run("watch.sh");
    expect(out).toBe(watched());
    expect(slotTaken("watch.1")).toBe(true);
    expect(slotTaken("vitest.1")).toBe(false);
  });

  it("passes extra arguments on", () => {
    expect(run("watch.sh", { args: ["--reporter=dot"] }).out).toBe(watched(" --reporter=dot"));
  });

  it("defaults to one watch slot, whatever SANDSWORN_VITEST_SLOTS says", () => {
    const second = run("watch.sh", {
      env: { SANDSWORN_WATCH_SLOTS: undefined, SANDSWORN_VITEST_SLOTS: "3" },
      hold: ["watch.1"],
    });
    expect(second.status).toBe(75);
    expect(second.out).toBe("");
    expect(slotTaken("watch.2")).toBe(false);
  });

  it("makes a second watcher give up while the first holds the only slot", () => {
    const second = run("watch.sh", { env: { SANDSWORN_WATCH_SLOTS: "1" }, hold: ["watch.1"] });
    expect(second.status).toBe(75);
    expect(second.err).toContain("giving up");
  });

  it("lets a second watcher take watch.2 when SANDSWORN_WATCH_SLOTS is 2", () => {
    const second = run("watch.sh", { env: { SANDSWORN_WATCH_SLOTS: "2" }, hold: ["watch.1"] });
    expect(second.status).toBe(0);
    expect(second.out).toBe(watched());
    expect(slotTaken("watch.2")).toBe(true);
  });

  it("counts watch slots from SANDSWORN_WATCH_SLOTS, not SANDSWORN_VITEST_SLOTS", () => {
    const third = run("watch.sh", {
      env: { SANDSWORN_WATCH_SLOTS: "2", SANDSWORN_VITEST_SLOTS: "3" },
      hold: ["watch.1", "watch.2"],
    });
    expect(third.status).toBe(75);
    expect(slotTaken("watch.3")).toBe(false);
  });
});

describe("changed-files", () => {
  it("lists branch commits and working tree changes, not upstream-only commits", () => {
    write("src/old.ts", "x\n");
    for (const file of ["src/new.ts", "src/ünï.ts", "eslint.config.js", "a.mjs", "b.cjs"]) {
      write(file);
    }
    for (const file of ["run.sh", "data.json", "notes.ts.md", "src/types.d.ts.map"]) write(file);
    write("README.md", "x\n");
    write(".gitignore", "src/ignored.ts\n");
    write("src/ignored.ts");
    git("rm", "-q", "-f", "src/gone.ts");
    expect(run("changed-files.sh").out).toBe(
      "a.mjs\nb.cjs\neslint.config.js\nsrc/branch.ts\nsrc/new.ts\nsrc/old.ts\nsrc/ünï.ts\n",
    );
  });

  it("leaves out a file deleted from the working tree without staging", () => {
    rmSync(join(fx.repo, "src/gone.ts"));
    expect(run("changed-files.sh").out).toBe("src/branch.ts\n");
  });

  it("leaves out a file the branch deleted", () => {
    git("rm", "-q", "src/gone.ts");
    git("commit", "-q", "-m", "delete");
    expect(run("changed-files.sh").out).toBe("src/branch.ts\n");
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

  it("runs eslint on the changed files only, without warning about ignored ones", () => {
    write("src/new.ts");
    expect(run("lint-changed.sh").out).toBe(
      "exec eslint --no-warn-ignored src/branch.ts src/new.ts\n",
    );
  });

  it("passes extra arguments on", () => {
    expect(run("lint-changed.sh", { args: ["--max-warnings=0"] }).out).toBe(
      "exec eslint --no-warn-ignored --max-warnings=0 src/branch.ts\n",
    );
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
      expect(slotTaken("vitest.1") || slotTaken("watch.1")).toBe(false);
    },
  );
});
