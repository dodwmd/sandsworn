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
const PIDS_PER_STEP = 3;
const pidFiles = (name: string): string[] =>
  ["step", "child", "grandchild"].map((kind) => join(pidDir, `${name}.${kind}`));

const addHungStep = (name: string): void => {
  const record = (kind: string, value: string): string =>
    `echo ${value} > "$PID_DIR/${name}.${kind}.tmp" && mv "$PID_DIR/${name}.${kind}.tmp" "$PID_DIR/${name}.${kind}"`;
  const inner = `sleep 30 & ${record("grandchild", "$!")}; wait`;
  addStep(name, `bash -c '${inner}' &\n${record("child", "$!")}\n${record("step", "$$")}\nwait`);
};

addStep("good", "echo good-output");
addStep("slow", 'sleep 0.5; touch "$SLOW_DONE"; echo slow-output');
HUNG_STEPS.forEach(addHungStep);
for (const name of ["typecheck", "lint", "format-check", "deps", "dead", "dup"]) {
  addStep(name, `sleep 0.5; echo ${name} >> "$RAN_LOG"`);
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
const killQuietly = (pid: number): void => {
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    // already gone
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
const recordedPids = (names: readonly string[]): number[] =>
  names.flatMap(pidFiles).flatMap((file) => readPid(file) ?? []);
const allRecorded = (names: readonly string[]): boolean =>
  recordedPids(names).length === names.length * PIDS_PER_STEP;
const stepPids = (names: readonly string[]): number[] =>
  names.flatMap((name) => readPid(pidFiles(name)[0]) ?? []);
const ownsPid = (pid: number): boolean => {
  try {
    return readFileSync(`/proc/${pid}/environ`, "utf8").split("\0").includes(`PID_DIR=${pidDir}`);
  } catch {
    return false;
  }
};
const killOwned = (pids: readonly number[], signalPid: (pid: number) => number): void => {
  for (const pid of pids.filter(ownsPid)) killQuietly(signalPid(pid));
};
const forgetPids = (names: readonly string[]): void => {
  for (const file of names.flatMap(pidFiles)) rmSync(file, { force: true });
};

interface RunnerHandle {
  readonly runner: ChildProcess;
  readonly names: readonly string[];
  readonly exited: Promise<number | null>;
  stopped: boolean;
}

const handles: RunnerHandle[] = [];
const killRunning = async (handle: RunnerHandle): Promise<void> => {
  if (handle.runner.pid !== undefined) killQuietly(handle.runner.pid);
  await until(() => allRecorded(handle.names));
  killOwned(stepPids(handle.names), (pid) => -pid);
  killOwned(recordedPids(handle.names), (pid) => pid);
  forgetPids(handle.names);
};
const cleanUp = async (): Promise<void> => {
  for (const handle of handles.splice(0)) {
    if (!handle.stopped) await killRunning(handle);
  }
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
  PID_DIR: pidDir,
  SLOW_DONE: slowDone,
  RAN_LOG: ranLog,
  SANDSWORN_QUALITY_STEPS: steps,
});

const run = (steps: string): SpawnSyncReturns<string> =>
  spawnSync(join(scripts, "quality.sh"), {
    cwd: dir,
    encoding: "utf8",
    env: hermeticEnv(steps),
  });

const startRunner = async (names: readonly string[]): Promise<RunnerHandle> => {
  const runner = spawn(join(scripts, "quality.sh"), {
    cwd: dir,
    env: hermeticEnv(names.join(" ")),
  });
  const exited = new Promise<number | null>((done) => runner.on("exit", done));
  const handle: RunnerHandle = { runner, names, exited, stopped: false };
  handles.push(handle);
  expect(await until(() => allRecorded(names))).toBe(true);
  return handle;
};

const exitStatusWithin = (
  handle: RunnerHandle,
  budgetMs: number,
): Promise<number | null | string> =>
  Promise.race([handle.exited, delay(budgetMs, "still running")]);

const expectStopped = async (signal: NodeJS.Signals, status: number): Promise<void> => {
  const handle = await startRunner(HUNG_STEPS);
  const pids = recordedPids(handle.names);
  handle.runner.kill(signal);
  expect(await exitStatusWithin(handle, 2000)).toBe(status);
  expect(await until(() => pids.every((pid) => !isAlive(pid)))).toBe(true);
  handle.stopped = true;
  forgetPids(handle.names);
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
