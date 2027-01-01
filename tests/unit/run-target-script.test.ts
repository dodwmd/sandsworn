import { spawn, spawnSync, type SpawnSyncReturns } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = resolve(HERE, "../../scripts/run-target.sh");
const FIXTURE = resolve(HERE, "fixtures/memory-targets.sh");
const dir = mkdtempSync(join(tmpdir(), "run-target-"));
const SCOPES =
  !process.env.CI &&
  spawnSync("/bin/sh", ["-c", "systemd-run --user --scope --quiet true"], { stdio: "ignore" })
    .status === 0;
const leftovers: number[] = [];

beforeAll(() => {
  const result = spawnSync(FIXTURE, [dir, SCRIPT], { encoding: "utf8" });
  expect(result.status, result.stderr).toBe(0);
});

afterAll(() => {
  for (const pid of leftovers) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // already gone
    }
  }
  rmSync(dir, { recursive: true, force: true });
});

const environment = (vars: Record<string, string | undefined>): NodeJS.ProcessEnv => {
  const merged: Record<string, string | undefined> = {
    ...process.env,
    SANDSWORN_MEMORY_MAX: "off",
    NODE_OPTIONS: undefined,
    CI: undefined,
    ...vars,
  };
  return Object.fromEntries(Object.entries(merged).filter(([, value]) => value !== undefined));
};

const run = (target: string, vars: Record<string, string | undefined>): SpawnSyncReturns<string> =>
  spawnSync(join(dir, "scripts/run-target.sh"), [target], {
    env: environment(vars),
    encoding: "utf8",
  });

const alive = (pid: number): boolean => {
  try {
    return !(readFileSync(`/proc/${String(pid)}/stat`, "utf8").split(") ")[1] ?? "").startsWith(
      "Z",
    );
  } catch {
    return false;
  }
};

const scopesLeft = (target: string): string =>
  spawnSync(
    "/bin/sh",
    ["-c", `systemctl --user list-units --all --plain --no-legend 'sandsworn-${target}-*'`],
    { encoding: "utf8" },
  ).stdout;

const leaveChild = (signal: NodeJS.Signals | "exit"): Promise<number> =>
  new Promise((done) => {
    const args = signal === "exit" ? ["leaves-child", "exit"] : ["leaves-child"];
    const wrapper = spawn(join(dir, "scripts/run-target.sh"), args, {
      env: environment({ SANDSWORN_MEMORY_MAX: "256M" }),
      detached: true,
      stdio: ["ignore", "pipe", "ignore"],
    });
    let child = 0;
    wrapper.stdout.on("data", (chunk: Buffer) => {
      child = Number(chunk.toString().trim());
      leftovers.push(child);
      if (signal !== "exit") process.kill(-(wrapper.pid ?? 0), signal);
    });
    wrapper.on("close", () => {
      done(child);
    });
  });

describe("scripts/run-target.sh", () => {
  it("caps the heap of node processes and keeps the caller's own options after the cap", () => {
    expect(run("options", {}).stdout).toBe("--max-old-space-size=3072\n");
    expect(run("options", { NODE_OPTIONS: "--max-old-space-size=900" }).stdout).toBe(
      "--max-old-space-size=3072 --max-old-space-size=900\n",
    );
  });

  it("fails a target whose node process outgrows the heap cap", () => {
    const result = run("heap-hog", { SANDSWORN_NODE_HEAP_MB: "32" });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("heap out of memory");
  });

  it("says once that there is no ceiling when no user manager is reachable, except in CI", () => {
    const noBus = { SANDSWORN_MEMORY_MAX: undefined, DBUS_SESSION_BUS_ADDRESS: undefined };
    const missing = run("options", { ...noBus, XDG_RUNTIME_DIR: undefined });
    expect(missing.stderr).toBe(
      "make options: no systemd user manager, so no SANDSWORN_MEMORY_MAX ceiling\n",
    );
    expect(missing.status).toBe(0);
    expect(run("options", { ...noBus, XDG_RUNTIME_DIR: undefined, CI: "true" }).stderr).toBe("");
  });

  it.skipIf(!SCOPES)(
    "kills a target whose grandchild outgrows the memory ceiling, says why and leaves no unit",
    () => {
      const result = run("buffer-hog", {
        SANDSWORN_NODE_HEAP_MB: "32",
        SANDSWORN_MEMORY_MAX: "256M",
      });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain(
        "make buffer-hog: killed at the 256M memory ceiling; SANDSWORN_MEMORY_MAX changes it",
      );
      expect(scopesLeft("buffer-hog")).toBe("");
    },
  );

  it.skipIf(!SCOPES).each(["exit", "SIGINT", "SIGTERM", "SIGHUP"] as const)(
    "stops what the target left behind on %s",
    async (signal) => {
      const child = await leaveChild(signal);
      expect(child).toBeGreaterThan(0);
      expect(alive(child)).toBe(false);
      expect(scopesLeft("leaves-child")).toBe("");
    },
  );
});
