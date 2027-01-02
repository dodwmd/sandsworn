import { spawn, spawnSync, type SpawnSyncReturns } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSandbox } from "./support/scriptSandbox";

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), "../../scripts/slot.sh");
const sandbox = createSandbox("slot-");
const { dir } = sandbox;
const spawned: ReturnType<typeof spawn>[] = [];
afterAll(() => {
  for (const child of spawned) {
    try {
      process.kill(-(child.pid ?? 0), "SIGKILL");
    } catch {
      // already gone
    }
  }
  sandbox.dispose();
});
beforeEach(() => {
  vi.stubEnv("SANDSWORN_SLOT_WAIT_S", "0");
  vi.stubEnv("CI", "true");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const env = (ci = false): NodeJS.ProcessEnv =>
  sandbox.env({ XDG_RUNTIME_DIR: dir, ...(ci ? { CI: "true" } : {}) });

const runSlot = (args: string[], ci = false): SpawnSyncReturns<string> =>
  spawnSync(SCRIPT, args, { env: env(ci), encoding: "utf8" });

const started = async (file: string): Promise<void> => {
  while (!existsSync(file)) await new Promise((done) => setTimeout(done, 20));
};

const finished = (child: ReturnType<typeof spawn>): Promise<string> =>
  new Promise((done) => {
    let stderr = "";
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on("close", () => {
      done(stderr);
    });
  });

describe("scripts/slot.sh", () => {
  it("runs the command and passes its exit status through", () => {
    const result = runSlot(["t-status", "1", "bash", "-c", "echo ran; exit 3"]);
    expect(result.stdout).toBe("ran\n");
    expect(result.status).toBe(3);
  });

  it("makes a second run wait while the only slot is busy", async () => {
    const log = join(dir, "order.log");
    const release = join(dir, "release");
    const holdUntilReleased = `echo a-start >> ${log}; for i in $(seq 600); do [ -e ${release} ] && break; sleep 0.05; done; echo a-end >> ${log}`;
    const first = spawn(SCRIPT, ["t-wait", "1", "bash", "-c", holdUntilReleased], {
      env: env(),
      detached: true,
    });
    spawned.push(first);
    await started(log);
    const second = spawn(SCRIPT, ["t-wait", "1", "bash", "-c", `echo b >> ${log}`], {
      env: env(),
      detached: true,
    });
    spawned.push(second);
    const waitNote = await new Promise<string>((done) => {
      let text = "";
      second.stderr.on("data", (chunk: Buffer) => {
        text += chunk.toString();
        if (/since .*\n$/.test(text)) done(text);
      });
    });
    writeFileSync(release, "");
    await Promise.all([finished(first), finished(second)]);
    expect(waitNote).toMatch(
      new RegExp(
        `^t-wait: all 1 slots are busy; waiting up to 3600 s \\(SANDSWORN_SLOT_WAIT_S\\)\\. Holders:\\npid ${String(first.pid)} in ${process.cwd()} since \\d\\d:\\d\\d:\\d\\d\\n$`,
      ),
    );
    expect(readFileSync(log, "utf8")).toBe("a-start\na-end\nb\n");
  });

  it("rejects a slot count below 1", () => {
    const result = runSlot(["t-zero", "0", "echo", "ran"]);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      "t-zero: the slot count must be a whole number of at least 1, got '0'\n",
    );
  });

  it("gives up with exit 75 after SANDSWORN_SLOT_WAIT_S", async () => {
    const ready = join(dir, "bounded-ready");
    const hold = `touch ${ready}; sleep 30`;
    const holder = spawn(SCRIPT, ["t-bound", "1", "bash", "-c", hold], {
      env: env(),
      detached: true,
    });
    await started(ready);
    const result = spawnSync(SCRIPT, ["t-bound", "1", "echo", "ran"], {
      env: { ...env(), SANDSWORN_SLOT_WAIT_S: "0" },
      encoding: "utf8",
    });
    process.kill(-(holder.pid ?? 0));
    await finished(holder);
    expect(result.status).toBe(75);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      "t-bound: no slot came free in 0 s (SANDSWORN_SLOT_WAIT_S); giving up\n",
    );
  });

  it("does not let a process the command leaves behind hold the slot", () => {
    const left = runSlot(["t-orphan", "1", "bash", "-c", "sleep 30 >/dev/null 2>&1 & echo $!"]);
    const next = runSlot(["t-orphan", "1", "echo", "free"]);
    process.kill(Number(left.stdout.trim()));
    expect(next.stdout).toBe("free\n");
    expect(next.stderr).toBe("");
  });

  it("runs the command at once in CI even when the slot is busy", async () => {
    const ready = join(dir, "ci-ready");
    const hold = `touch ${ready}; sleep 30`;
    const holder = spawn(SCRIPT, ["t-ci", "1", "bash", "-c", hold], { env: env(), detached: true });
    await started(ready);
    const result = runSlot(["t-ci", "1", "echo", "ci"], true);
    process.kill(-(holder.pid ?? 0));
    await finished(holder);
    expect(result.stdout).toBe("ci\n");
    expect(result.stderr).toBe("");
  });
});
