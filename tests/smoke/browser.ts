import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface Browser {
  readonly port: number;
  close(): Promise<void>;
}

const FLAGS = [
  "--headless=new",
  "--no-sandbox",
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
  "--ignore-gpu-blocklist",
  "--window-size=1280,720",
  "--remote-debugging-port=0",
];

const LAUNCH_TIMEOUT_MS = 20000;
const EXIT_TIMEOUT_MS = 5000;
const POLL_MS = 50;
const RM_RETRIES = 20;
const RM_RETRY_MS = 250;

function readPort(child: ChildProcess): Promise<number> {
  return new Promise((resolve, reject) => {
    let log = "";
    const timer = setTimeout(() => {
      reject(new Error(`browser did not print its DevTools URL in time:\n${log}`));
    }, LAUNCH_TIMEOUT_MS);
    const fail = (error: Error): void => {
      clearTimeout(timer);
      reject(error);
    };
    child.stderr?.on("data", (chunk: Buffer) => {
      log += chunk.toString();
      const match = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(log);
      if (!match) return;
      clearTimeout(timer);
      resolve(Number(match[1]));
    });
    child.on("error", fail);
    child.on("exit", () => {
      fail(new Error(`browser exited before listening:\n${log}`));
    });
  });
}

const sleep = (ms: number): Promise<void> =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

function groupAlive(pid: number): boolean {
  try {
    process.kill(-pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function terminate(child: ChildProcess): Promise<void> {
  const { pid } = child;
  if (pid === undefined || !groupAlive(pid)) return;
  process.kill(-pid, "SIGTERM");
  for (let waited = 0; waited < EXIT_TIMEOUT_MS && groupAlive(pid); waited += POLL_MS) {
    await sleep(POLL_MS);
  }
  if (groupAlive(pid)) process.kill(-pid, "SIGKILL");
}

const live = new Set<() => Promise<void>>();

export async function closeAll(): Promise<void> {
  await Promise.all([...live].map((release) => release()));
}

export async function launch(executable: string): Promise<Browser> {
  const profile = mkdtempSync(join(tmpdir(), "sandsworn-smoke-"));
  const child = spawn(executable, [...FLAGS, `--user-data-dir=${profile}`, "about:blank"], {
    stdio: ["ignore", "ignore", "pipe"],
    detached: true,
    env: { ...process.env, TMPDIR: profile },
  });
  const release = async (): Promise<void> => {
    live.delete(release);
    await terminate(child);
    rmSync(profile, {
      recursive: true,
      force: true,
      maxRetries: RM_RETRIES,
      retryDelay: RM_RETRY_MS,
    });
  };
  live.add(release);
  try {
    return { port: await readPort(child), close: release };
  } catch (error) {
    await release();
    throw error;
  }
}
