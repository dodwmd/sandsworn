import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll } from "vitest";

export interface HookRun {
  status: number | null;
  stdout: string;
  stderr: string;
}

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const HOOKS = join(ROOT, ".claude/hooks");
export const scratch = realpathSync(mkdtempSync(join(resolve(tmpdir()), "claude-hooks-")));
afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

export const runHook = (
  script: string,
  input: unknown,
  env: Record<string, string> = {},
  cwd = scratch,
): HookRun => {
  const stdin = typeof input === "string" ? input : JSON.stringify(input);
  const result = spawnSync(process.execPath, [join(HOOKS, script)], {
    input: stdin,
    encoding: "utf8",
    cwd,
    env: { PATH: dirname(process.execPath), HOME: scratch, ...env },
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
};

export const newDir = (prefix: string): string => mkdtempSync(join(scratch, prefix));

export const writeText = (path: string, text: string): string => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  return path;
};
