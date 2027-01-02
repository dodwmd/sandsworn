import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  NON_DEFAULTS,
  findOnPath,
  cpus,
  fx,
  git,
  run,
  share,
  slotTaken,
  useFixture,
  write,
} from "./innerLoopFixture";

useFixture();

const UTF8_LOCALE = "en_US.UTF-8";

describe("fixture", () => {
  it("has a fork point different from HEAD and origin/main", () => {
    const head = git("rev-parse", "HEAD");
    expect(fx.fork).toMatch(/^[0-9a-f]{40}$/);
    expect(git("merge-base", "origin/main", "HEAD")).toBe(fx.fork);
    expect(new Set([fx.fork, head, fx.upstream]).size).toBe(3);
    expect(git("rev-parse", "origin/main")).toBe(fx.upstream);
  });

  it("uses non-default values for every setting the scripts read", () => {
    expect(NON_DEFAULTS.SANDSWORN_VITEST_SLOTS).not.toBe("2");
    expect(NON_DEFAULTS.SANDSWORN_WATCH_SLOTS).not.toBe("1");
    expect(NON_DEFAULTS.SANDSWORN_SLOT_WAIT_S).not.toBe("3600");
  });
});

describe("fixture hermeticity", () => {
  it("refuses to run git outside its own directory", () => {
    const repo = fx.repo;
    fx.repo = tmpdir();
    try {
      expect(() => git("status")).toThrow("refusing to run outside the fixture directory");
    } finally {
      fx.repo = repo;
    }
  });

  it("refuses to run a script outside its own directory", () => {
    const repo = fx.repo;
    fx.repo = tmpdir();
    try {
      expect(() => run("changed-files.sh")).toThrow(
        "refusing to run outside the fixture directory",
      );
    } finally {
      fx.repo = repo;
    }
  });

  it("throws when git fails", () => {
    expect(() => git("rev-parse", "no-such-ref")).toThrow("exited 128");
  });

  it("does not see the caller's git environment", () => {
    expect(git("config", "--show-origin", "--list")).not.toContain("gpgsign");
    expect(git("var", "GIT_AUTHOR_IDENT")).toContain("t <t@t>");
  });

  it("sorts differently in a UTF-8 locale than in the C locale", () => {
    const sorted = (locale: string): string =>
      spawnSync(findOnPath("sort"), [], {
        input: "B\na\n",
        env: { PATH: process.env.PATH, LC_ALL: locale },
        encoding: "utf8",
      }).stdout;
    expect(sorted(UTF8_LOCALE)).not.toBe(sorted("C"));
  });

  it("keeps a deleted file from being paired with an added one as a rename", () => {
    git("rm", "-q", "src/gone.ts");
    git("commit", "-q", "-m", "delete");
    const status = git("diff", "-M", "--name-status", fx.fork, "HEAD");
    expect(status).toContain("D\tsrc/gone.ts");
    expect(status).not.toMatch(/^R/m);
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

  it("counts vitest slots from SANDSWORN_VITEST_SLOTS", () => {
    const third = run("test-changed.sh", {
      env: { SANDSWORN_VITEST_SLOTS: "3" },
      hold: ["vitest.1", "vitest.2"],
    });
    expect(third.status).toBe(0);
    expect(slotTaken("vitest.3")).toBe(true);
  });

  it("defaults to two vitest slots when SANDSWORN_VITEST_SLOTS is unset", () => {
    const second = run("test-changed.sh", {
      env: { SANDSWORN_VITEST_SLOTS: undefined },
      hold: ["vitest.1"],
    });
    expect(second.status).toBe(0);
    expect(slotTaken("vitest.2")).toBe(true);
    const third = run("test-changed.sh", {
      env: { SANDSWORN_VITEST_SLOTS: undefined },
      hold: ["vitest.1", "vitest.2"],
    });
    expect(third.status).toBe(75);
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

  it("sorts by byte order whatever the caller's locale", () => {
    for (const file of ["src/a.ts", "src/B.ts"]) write(file);
    expect(run("changed-files.sh", { env: { LC_ALL: UTF8_LOCALE } }).out).toBe(
      "src/B.ts\nsrc/a.ts\nsrc/branch.ts\n",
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

  it("lists a file once when it is both a deleted tracked path and untracked", () => {
    git("rm", "-q", "--cached", "src/old.ts");
    expect(run("changed-files.sh").out).toBe("src/branch.ts\nsrc/old.ts\n");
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
      "exec eslint --max-warnings 0 --no-warn-ignored src/branch.ts src/new.ts\n",
    );
  });

  it("passes extra arguments on", () => {
    expect(run("lint-changed.sh", { args: ["--max-warnings=0"] }).out).toBe(
      "exec eslint --max-warnings 0 --no-warn-ignored --max-warnings=0 src/branch.ts\n",
    );
  });
});

describe("exit status", () => {
  it.each(["lint-changed.sh", "test-changed.sh", "watch.sh"])(
    "%s passes on the status of the tool it runs",
    (script) => {
      expect(run(script, { pnpmStatus: 7 }).status).toBe(7);
    },
  );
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
