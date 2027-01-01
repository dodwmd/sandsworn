import { spawn, spawnSync, type ChildProcess, type SpawnSyncReturns } from "node:child_process";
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
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";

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
const childPidFile = join(dir, "hung-child.pid");
const home = join(dir, "home");
mkdirSync(home);
const ranLog = join(dir, "ran.log");
addStep("slow", `sleep 0.5; touch ${slowDone}; echo slow-output`);
addStep("hung", `sleep 30 & echo $! > ${childPidFile}; echo $$ > ${pidFile}; wait`);
for (const name of ["typecheck", "lint", "format-check", "deps", "dead", "dup"]) {
  addStep(name, `sleep 0.5; echo ${name} >> ${ranLog}`);
}
addStep("bad-one", "echo bad-one-output; exit 3");
addStep("bad-two", "echo bad-two-output; exit 4");
const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const readPid = (file: string): number | undefined =>
  existsSync(file) ? Number(readFileSync(file, "utf8")) : undefined;
const runners: ChildProcess[] = [];
const killLeftovers = (): void => {
  for (const runner of runners.splice(0)) runner.kill("SIGKILL");
  for (const file of [pidFile, childPidFile]) {
    const pid = readPid(file);
    if (pid !== undefined && isAlive(pid)) process.kill(pid, "SIGKILL");
  }
};
afterAll(() => {
  killLeftovers();
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  for (const file of [slowDone, pidFile, childPidFile, ranLog]) rmSync(file, { force: true });
});
afterEach(killLeftovers);

const hermeticEnv = (steps: string): NodeJS.ProcessEnv => ({
  PATH: process.env.PATH,
  HOME: home,
  TMPDIR: home,
  SANDSWORN_QUALITY_STEPS: steps,
});

const run = (steps: string): SpawnSyncReturns<string> =>
  spawnSync(join(scripts, "quality.sh"), {
    cwd: dir,
    encoding: "utf8",
    env: hermeticEnv(steps),
  });

const until = async (condition: () => boolean, what: string): Promise<void> => {
  for (let attempt = 0; attempt < 250; attempt++) {
    if (condition()) return;
    await delay(20);
  }
  throw new Error(`gave up waiting for ${what}`);
};

interface HungRun {
  readonly exited: Promise<number | null>;
  readonly runner: ChildProcess;
  readonly stepPid: number;
  readonly childPid: number;
}

const startHung = async (): Promise<HungRun> => {
  const runner = spawn(join(scripts, "quality.sh"), { cwd: dir, env: hermeticEnv("hung") });
  runners.push(runner);
  const exited = new Promise<number | null>((done) => runner.on("exit", done));
  await until(() => existsSync(pidFile), "the hung step to start");
  return {
    exited,
    runner,
    stepPid: Number(readFileSync(pidFile, "utf8")),
    childPid: Number(readFileSync(childPidFile, "utf8")),
  };
};

const expectStopped = async (signal: NodeJS.Signals, status: number): Promise<void> => {
  const hung = await startHung();
  hung.runner.kill(signal);
  expect(await hung.exited).toBe(status);
  await until(
    () => !isAlive(hung.stepPid) && !isAlive(hung.childPid),
    "the step tree to die",
  ).catch(() => undefined);
  expect(isAlive(hung.stepPid)).toBe(false);
  expect(isAlive(hung.childPid)).toBe(false);
};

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

  it("stops every step and its children when the runner receives SIGTERM", async () => {
    await expectStopped("SIGTERM", 143);
  });

  it("stops every step and its children when the runner receives SIGINT", async () => {
    await expectStopped("SIGINT", 130);
  });
});
