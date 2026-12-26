import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface Browser {
  readonly port: number;
  close(): void;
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

function readPort(child: ChildProcess): Promise<number> {
  return new Promise((resolve, reject) => {
    let log = "";
    child.stderr?.on("data", (chunk: Buffer) => {
      log += chunk.toString();
      const match = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(log);
      if (match) resolve(Number(match[1]));
    });
    child.on("exit", () => {
      reject(new Error(`browser exited before listening:\n${log}`));
    });
  });
}

export async function launch(executable: string): Promise<Browser> {
  const profile = mkdtempSync(join(tmpdir(), "sandsworn-smoke-"));
  const child = spawn(executable, [...FLAGS, `--user-data-dir=${profile}`, "about:blank"], {
    stdio: ["ignore", "ignore", "pipe"],
  });
  const port = await readPort(child);
  return {
    port,
    close() {
      child.removeAllListeners("exit");
      child.kill();
      rmSync(profile, { recursive: true, force: true });
    },
  };
}
