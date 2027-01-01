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
const dir = mkdtempSync(join(resolve(tmpdir()), "quality-"));
const scripts = join(dir, "scripts");
const pidDir = join(dir, "pids");
const home = join(dir, "home");
for (const made of [scripts, pidDir, home]) mkdirSync(made);
copyFileSync(join(SCRIPTS, "quality.sh"), join(scripts, "quality.sh"));
chmodSync(join(scripts, "quality.sh"), 0o755);
const addStep = (name: string, body: string): void => {
  writeFileSync(join(scripts, `${name}.sh`), `#!/usr/bin/env bash\n${body}\n`);
  chmodSync(join(scripts, `${name}.sh`), 0o755);
};
const slowDone = join(dir, "slow-done");
const ranLog = join(dir, "ran.log");
const HUNG_STEPS = ["hung-a", "hung-b"];
const pidFiles = (name: string): string[] =>
  ["step", "child", "grandchild"].map((kind) => join(pidDir, `${name}.${kind}`));

const addHungStep = (name: string): void => {
  const [step, child, grandchild] = pidFiles(name);
  const record = (file: string, value: string): string =>
    `echo ${value} > ${file}.tmp && mv ${file}.tmp ${file}`;
  const inner = `sleep 30 & ${record(grandchild, "$!")}; wait`;
  addStep(name, `bash -c '${inner}' &\n${record(child, "$!")}\n${record(step, "$$")}\nwait`);
};

addStep("good", "echo good-output");
addStep("slow", `sleep 0.5; touch ${slowDone}; echo slow-output`);
HUNG_STEPS.forEach(addHungStep);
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
const readPid = (file: string): number | undefined => {
  if (!existsSync(file)) return undefined;
  const pid = Number(readFileSync(file, "utf8").trim());
  return Number.isInteger(pid) && pid > 0 ? pid : undefined;
};
const until = async (condition: () => boolean, budgetMs = 2000): Promise<boolean> => {
  const deadline = Date.now() + budgetMs;
  while (Date.now() < deadline) {
    if (condition()) return true;
    await delay(20);
  }
  return condition();
};
const forgetPids = (names: readonly string[]): void => {
  for (const file of names.flatMap(pidFiles)) rmSync(file, { force: true });
};
const killStepGroup = (name: string): void => {
  const stepPid = readPid(pidFiles(name)[0]);
  if (stepPid === undefined) return;
  try {
    process.kill(-stepPid, "SIGKILL");
  } catch {
    // group already gone
  }
};

const runners: ChildProcess[] = [];
const startedSteps: string[] = [];
const cleanUp = async (): Promise<void> => {
  for (const runner of runners.splice(0)) runner.kill("SIGKILL");
  const names = startedSteps.splice(0);
  for (const name of names) {
    await until(() => readPid(pidFiles(name)[0]) !== undefined);
    killStepGroup(name);
  }
  forgetPids(names);
};
afterAll(async () => {
  await cleanUp();
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  for (const file of [slowDone, ranLog]) rmSync(file, { force: true });
});
afterEach(cleanUp);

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

interface StartedRunner {
  readonly runner: ChildProcess;
  readonly exited: Promise<number | null>;
  readonly pids: number[];
}

const recordedPids = (names: readonly string[]): number[] =>
  names.flatMap(pidFiles).flatMap((file) => readPid(file) ?? []);

const startRunner = async (names: readonly string[]): Promise<StartedRunner> => {
  startedSteps.push(...names);
  const runner = spawn(join(scripts, "quality.sh"), {
    cwd: dir,
    env: hermeticEnv(names.join(" ")),
  });
  runners.push(runner);
  const exited = new Promise<number | null>((done) => runner.on("exit", done));
  const expected = names.length * 3;
  expect(await until(() => recordedPids(names).length === expected)).toBe(true);
  return { runner, exited, pids: recordedPids(names) };
};

const expectStopped = async (signal: NodeJS.Signals, status: number): Promise<void> => {
  const started = await startRunner(HUNG_STEPS);
  started.runner.kill(signal);
  expect(await started.exited).toBe(status);
  expect(await until(() => started.pids.every((pid) => !isAlive(pid)))).toBe(true);
  forgetPids(HUNG_STEPS);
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

  it("stops every step, its child and grandchild when the runner receives SIGTERM", async () => {
    await expectStopped("SIGTERM", 143);
  });

  it("stops every step, its child and grandchild when the runner receives SIGINT", async () => {
    await expectStopped("SIGINT", 130);
  });
});
