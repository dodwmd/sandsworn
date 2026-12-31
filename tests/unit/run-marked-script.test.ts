import { spawn, spawnSync, type SpawnSyncReturns } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), "../../scripts/run-marked.sh");
const dir = mkdtempSync(join(tmpdir(), "marked-"));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const leaveChild = (
  name: string,
  then: string,
): { args: string[]; pidFile: string; profile: string } => {
  const profile = join(dir, name, "ssw-Xyz789");
  mkdirSync(profile, { recursive: true });
  const pidFile = join(dir, name, "child.pid");
  const idle = `setsid node -e 'setInterval(() => {}, 1000)' -- --user-data-dir=${profile}`;
  const child = `${idle} >/dev/null 2>&1 &`;
  return { args: ["bash", "-c", `${child} echo $! > ${pidFile}; ${then}`], pidFile, profile };
};

const run = (args: string[], tmp: string): SpawnSyncReturns<string> =>
  spawnSync(SCRIPT, args, { encoding: "utf8", env: { ...process.env, TMPDIR: tmp } });

describe("scripts/run-marked.sh", () => {
  it("passes the exit status through and says nothing when nothing is left", () => {
    const result = run(["bash", "-c", "exit 3"], dir);
    expect(result.status).toBe(3);
    expect(result.stderr).toBe("");
  });

  it("stops what the command left behind and removes its browser profile", () => {
    const { args, pidFile, profile } = leaveChild("normal", "true");
    const result = run(args, dirname(profile));
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("run-marked: stopped 1 processes left by bash\n");
    expect(alive(Number(readFileSync(pidFile, "utf8")))).toBe(false);
    expect(existsSync(profile)).toBe(false);
  });

  it("exits 143 on SIGTERM and stops the command and its leftovers within the grace", async () => {
    const { args, pidFile } = leaveChild("term", "sleep 30");
    const marked = spawn(SCRIPT, args, { env: { ...process.env, SANDSWORN_RUN_GRACE_S: "5" } });
    while (!existsSync(pidFile) || readFileSync(pidFile, "utf8") === "") {
      await new Promise((done) => setTimeout(done, 20));
    }
    const sent = Date.now();
    marked.kill("SIGTERM");
    const status = await new Promise<number | null>((done) => {
      marked.on("close", done);
    });
    expect(status).toBe(143);
    expect(Date.now() - sent).toBeLessThan(4000);
    expect(alive(Number(readFileSync(pidFile, "utf8")))).toBe(false);
  });
});
