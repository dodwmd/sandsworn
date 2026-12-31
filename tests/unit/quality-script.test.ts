import { spawn, spawnSync, type SpawnSyncReturns } from "node:child_process";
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
import { setTimeout as delay } from "node:timers/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

const SCRIPTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../scripts");
const dir = mkdtempSync(join(tmpdir(), "quality-"));
const scripts = join(dir, "scripts");
mkdirSync(scripts);
copyFileSync(join(SCRIPTS, "quality.sh"), join(scripts, "quality.sh"));
chmodSync(join(scripts, "quality.sh"), 0o755);
const addStep = (name: string, body: string): void => {
  writeFileSync(join(scripts, `${name}.sh`), `#!/usr/bin/env bash\n${body}\n`);
  chmodSync(join(scripts, `${name}.sh`), 0o755);
};
addStep("good", "echo good-output");
const slowDone = join(dir, "slow-done");
const pidFile = join(dir, "hung.pid");
const ranLog = join(dir, "ran.log");
addStep("slow", `sleep 0.5; touch ${slowDone}; echo slow-output`);
addStep("hung", `echo $$ > ${pidFile}; sleep 30`);
for (const name of ["typecheck", "lint", "format-check", "deps", "dead", "dup"]) {
  addStep(name, `sleep 0.5; echo ${name} >> ${ranLog}`);
}
addStep("bad-one", "echo bad-one-output; exit 3");
addStep("bad-two", "echo bad-two-output; exit 4");
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  rmSync(slowDone, { force: true });
  rmSync(pidFile, { force: true });
  rmSync(ranLog, { force: true });
});

const run = (steps: string): SpawnSyncReturns<string> =>
  spawnSync(join(scripts, "quality.sh"), {
    cwd: dir,
    encoding: "utf8",
    env: { ...process.env, SANDSWORN_QUALITY_STEPS: steps },
  });

describe("quality runner", () => {
  it("passes and hides step output when every step passes", () => {
    const result = run("good slow");
    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain("good-output");
  });

  it("fails and prints only the failed steps, each whole and in order", () => {
    const result = run("bad-one good bad-two");
    expect(result.status).toBe(1);
    expect(result.stdout).not.toContain("good-output");
    expect(result.stdout).toContain("bad-one-output");
    expect(result.stdout.indexOf("bad-two-output")).toBeGreaterThan(
      result.stdout.indexOf("bad-one-output"),
    );
  });

  it("waits for a slow step even when another fails first", () => {
    const result = run("bad-one slow");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("failed steps: bad-one");
    expect(existsSync(slowDone)).toBe(true);
  });

  it("runs steps concurrently and runs every one", () => {
    const started = Date.now();
    const result = run("typecheck lint format-check");
    expect(result.status).toBe(0);
    expect(Date.now() - started).toBeLessThan(1200);
    const ran = readFileSync(ranLog, "utf8")
      .trim()
      .split("\n")
      .sort((a, b) => a.localeCompare(b));
    expect(ran).toEqual(["format-check", "lint", "typecheck"]);
  });

  it("stops every step when the runner receives SIGTERM", async () => {
    const runner = spawn(join(scripts, "quality.sh"), {
      cwd: dir,
      env: { ...process.env, SANDSWORN_QUALITY_STEPS: "hung" },
    });
    while (!existsSync(pidFile)) await delay(20);
    const stepPid = Number(readFileSync(pidFile, "utf8"));
    const exited = new Promise<number | null>((done) => runner.on("exit", done));
    runner.kill("SIGTERM");
    expect(await exited).toBe(143);
    await delay(100);
    expect(() => process.kill(stepPid, 0)).toThrow();
  });
});
