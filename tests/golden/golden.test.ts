import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { atTicks, expectGolden, probeHashes } from "./golden";

const SCRIPT = resolve(import.meta.dirname, "../../scripts/golden-update.sh");
const PINNED = { "0": "aaaaaaaa", "9": "bbbbbbbb" };

let dir = "";
let savedCi: string | undefined;

beforeEach(() => {
  savedCi = process.env.CI;
  delete process.env.CI;
  dir = mkdtempSync(join(tmpdir(), "golden-"));
  process.env.GOLDEN_FILE = join(dir, "hashes.json");
  writeFileSync(join(dir, "hashes.json"), JSON.stringify({ zeta: { "1": "11111111" } }));
});

afterEach(() => {
  delete process.env.GOLDEN_FILE;
  delete process.env.GOLDEN_UPDATE;
  if (savedCi !== undefined) process.env.CI = savedCi;
  rmSync(dir, { recursive: true, force: true });
});

function pin(): void {
  writeFileSync(join(dir, "hashes.json"), JSON.stringify({ scenario: PINNED }));
}

describe("expectGolden", () => {
  it("passes when every tick matches", () => {
    pin();
    expect(() => {
      expectGolden("scenario", atTicks([0, 9], ["aaaaaaaa", "bbbbbbbb"]));
    }).not.toThrow();
  });

  it("names the scenario, the tick and the re-pin command on a mismatch", () => {
    pin();
    expect(() => {
      expectGolden("scenario", atTicks([0, 9], ["aaaaaaaa", "cccccccc"]));
    }).toThrow(/golden "scenario".*make golden-update/);
    expect(() => {
      expectGolden("scenario", atTicks([0, 9], ["aaaaaaaa", "cccccccc"]));
    }).toThrow(/'9': 'cccccccc'.*'9': 'bbbbbbbb'/);
  });

  it("fails when the actual run has a tick the pin lacks", () => {
    pin();
    expect(() => {
      expectGolden("scenario", atTicks([0, 9, 19], ["aaaaaaaa", "bbbbbbbb", "cccccccc"]));
    }).toThrow(/differs/);
  });

  it("fails a scenario missing from the file instead of writing it", () => {
    expect(() => {
      expectGolden("scenario", atTicks([0], ["aaaaaaaa"]));
    }).toThrow(/"scenario" is missing/);
    expect(readFileSync(join(dir, "hashes.json"), "utf8")).not.toContain("scenario");
  });

  it("records the scenario sorted by id when updating", () => {
    process.env.GOLDEN_UPDATE = "1";
    expectGolden("alpha", atTicks([0], ["aaaaaaaa"]));
    const written = readFileSync(join(dir, "hashes.json"), "utf8");
    const parsed = JSON.parse(written) as Record<string, unknown>;
    expect(Object.keys(parsed)).toEqual(["alpha", "zeta"]);
    expect(parsed.alpha).toEqual({ "0": "aaaaaaaa" });
    expect(written.endsWith("}\n")).toBe(true);
  });
});

describe("expectGolden guards", () => {
  it("compares unless GOLDEN_UPDATE is exactly 1", () => {
    pin();
    process.env.GOLDEN_UPDATE = "true";
    expect(() => {
      expectGolden("scenario", atTicks([0, 9], ["aaaaaaaa", "cccccccc"]));
    }).toThrow(/differs/);
  });

  it("refuses to record when CI is set", () => {
    process.env.GOLDEN_UPDATE = "1";
    process.env.CI = "true";
    expect(() => {
      expectGolden("alpha", atTicks([0], ["aaaaaaaa"]));
    }).toThrow(/CI/);
    expect(readFileSync(join(dir, "hashes.json"), "utf8")).not.toContain("alpha");
  });

  it("rejects ticks and hashes of different lengths", () => {
    expect(() => atTicks([0, 9], ["aaaaaaaa"])).toThrow(/2 ticks but 1 hashes/);
  });

  it("picks the hash at each probe tick and throws on a missing tick", () => {
    expect(probeHashes(["h0", "h1", "h2"], [0, 2])).toEqual({ "0": "h0", "2": "h2" });
    expect(() => probeHashes(["h0"], [0, 5])).toThrow(/tick 5/);
  });
});

describe("golden-update.sh", () => {
  const OLD = {
    alpha: { "0": "aaaaaaaa" },
    "control.beta": { "0": "bbbbbbbb" },
    gone: { "0": "g" },
  };
  const NEW = {
    alpha: { "0": "cccccccc" },
    "control.beta": { "0": "dddddddd" },
    fresh: { "0": "f" },
  };

  function stubRepo(status: string, pnpmFails = false): string {
    const script = join(dir, "scripts", "golden-update.sh");
    mkdirSync(join(dir, "scripts"));
    mkdirSync(join(dir, "bin"));
    mkdirSync(join(dir, "tests", "golden"), { recursive: true });
    copyFileSync(SCRIPT, script);
    writeFileSync(join(dir, "tests", "pinned.test.ts"), "expectGolden");
    writeFileSync(join(dir, "tests", "golden", "other.test.ts"), "expectGolden");
    writeFileSync(join(dir, "old.json"), JSON.stringify(OLD));
    writeFileSync(join(dir, "new.json"), JSON.stringify(NEW));
    stub(
      "git",
      `echo "$*" >> '${dir}/git.log'; case "$1" in status) echo '${status}';; show) cat '${dir}/old.json';; *) echo "git $*";; esac`,
    );
    writeFileSync(join(dir, "tests", "golden", "hashes.json"), JSON.stringify(OLD));
    const finish = pnpmFails ? "exit 1" : `cp '${dir}/new.json' tests/golden/hashes.json`;
    stub(
      "pnpm",
      `cp tests/golden/hashes.json '${dir}/entry.json'; echo "$GOLDEN_UPDATE $*" >> '${dir}/pnpm.log'; ${finish}`,
    );
    return script;
  }

  function stub(name: string, body: string): void {
    writeFileSync(join(dir, "bin", name), `#!/bin/sh\n${body}\n`);
    chmodSync(join(dir, "bin", name), 0o755);
  }

  function run(script: string): ReturnType<typeof spawnSync> {
    return spawnSync(script, {
      encoding: "utf8",
      env: { ...process.env, PATH: `${join(dir, "bin")}:${process.env.PATH ?? ""}` },
    });
  }

  it("refuses to run on a dirty tree", () => {
    const result = run(stubRepo(" M tests/golden/hashes.json"));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("working tree is dirty");
  });

  it("runs only the golden test files in update mode and names the scenarios that moved", () => {
    const result = run(stubRepo(""));
    expect(result.status).toBe(0);
    expect(readFileSync(join(dir, "pnpm.log"), "utf8")).toBe(
      "1 exec vitest run --no-file-parallelism tests/pinned.test.ts\n",
    );
    expect(readFileSync(join(dir, "entry.json"), "utf8").trim()).toBe("{}");
    expect(result.stdout).toContain("changed alpha");
    expect(result.stdout).toContain("added fresh");
    expect(result.stdout).toContain("removed gone");
    expect(result.stderr).toContain("CONTROL pins moved");
    expect(result.stderr).toContain("changed control.beta");
    const gitCalls = readFileSync(join(dir, "git.log"), "utf8");
    expect(gitCalls).toContain("--no-pager diff --stat -- tests/golden/hashes.json");
    expect(gitCalls).toContain("--no-pager diff -U0 -- tests/golden/hashes.json");
  });

  it("restores the file and exits 1 when the update run fails", () => {
    const result = run(stubRepo("", true));
    expect(result.status).toBe(1);
    expect(result.stdout).not.toContain("scenarios moved");
    expect(result.stderr).toContain("restored tests/golden/hashes.json");
    expect(readFileSync(join(dir, "git.log"), "utf8")).toContain(
      "checkout -- tests/golden/hashes.json",
    );
  });

  it("refuses before touching the file when CI is set", () => {
    const script = stubRepo("");
    const result = spawnSync(script, {
      encoding: "utf8",
      env: { ...process.env, CI: "true", PATH: `${join(dir, "bin")}:${process.env.PATH ?? ""}` },
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("CI is set");
    expect(readFileSync(join(dir, "tests", "golden", "hashes.json"), "utf8")).toBe(
      JSON.stringify(OLD),
    );
  });
});
