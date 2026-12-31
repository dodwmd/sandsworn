import { spawn, spawnSync, type SpawnSyncReturns } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), "../../scripts/slot.sh");
const dir = mkdtempSync(join(tmpdir(), "slot-"));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

const env = (ci = false): NodeJS.ProcessEnv => {
  const vars: NodeJS.ProcessEnv = { ...process.env, XDG_RUNTIME_DIR: dir };
  delete vars.CI;
  if (ci) vars.CI = "true";
  return vars;
};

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
    const holdUntilReleased = `echo a-start >> ${log}; until [ -e ${release} ]; do sleep 0.05; done; echo a-end >> ${log}`;
    const first = spawn(SCRIPT, ["t-wait", "1", "bash", "-c", holdUntilReleased], { env: env() });
    await started(log);
    const second = spawn(SCRIPT, ["t-wait", "1", "bash", "-c", `echo b >> ${log}`], { env: env() });
    const waitNote = await new Promise<string>((done) => {
      second.stderr.on("data", (chunk: Buffer) => {
        done(chunk.toString());
      });
    });
    writeFileSync(release, "");
    await Promise.all([finished(first), finished(second)]);
    expect(waitNote).toBe("t-wait: all 1 slots are busy with runs from other worktrees; waiting\n");
    expect(readFileSync(log, "utf8")).toBe("a-start\na-end\nb\n");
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
