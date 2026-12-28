import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = resolve(HERE, "../../scripts/require-main-ancestry.sh");
const FIXTURE = resolve(HERE, "fixtures/ancestry-repos.sh");
const dir = mkdtempSync(join(tmpdir(), "ancestry-"));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

interface Scenario {
  work: string;
  sha: string;
}

function setUp(scenario: string): Scenario {
  const result = spawnSync(FIXTURE, [join(dir, scenario), scenario], { encoding: "utf8" });
  expect(result.status, result.stderr).toBe(0);
  const [work = "", sha = ""] = result.stdout.trim().split("\n");
  return { work, sha };
}

function runCheck({ work, sha }: Scenario): { status: number | null; stderr: string } {
  const env = { ...process.env, GITHUB_SHA: sha };
  const result = spawnSync(SCRIPT, [], { cwd: work, env, encoding: "utf8" });
  return { status: result.status, stderr: result.stderr };
}

describe("scripts/require-main-ancestry.sh", () => {
  it("accepts a commit that is on main", () => {
    expect(runCheck(setUp("on-main")).status).toBe(0);
  });

  it("accepts a commit that main has since moved past", () => {
    expect(runCheck(setUp("behind")).status).toBe(0);
  });

  it("fetches main before judging a commit that arrived after the clone", () => {
    expect(runCheck(setUp("fresh")).status).toBe(0);
  });

  it("rejects a commit that is not on main", () => {
    const result = runCheck(setUp("off-main"));
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("not on main");
  });

  it("fails the fixture for an unknown scenario", () => {
    const result = spawnSync(FIXTURE, [join(dir, "bogus"), "bogus"], { encoding: "utf8" });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("unknown scenario");
  });

  it("fails the fixture when the scenario's commit fails", () => {
    const hooks = join(dir, "hooks");
    mkdirSync(hooks);
    writeFileSync(
      join(hooks, "pre-commit"),
      "#!/bin/sh\ngit diff --cached --name-only | grep -qx fresh && exit 1\nexit 0\n",
      { mode: 0o755 },
    );
    const env = {
      ...process.env,
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "core.hooksPath",
      GIT_CONFIG_VALUE_0: hooks,
    };
    const result = spawnSync(FIXTURE, [join(dir, "broken"), "fresh"], { env, encoding: "utf8" });
    expect(result.status).not.toBe(0);
  });
});
