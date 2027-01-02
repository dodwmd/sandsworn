import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export interface Sandbox {
  readonly dir: string;
  readonly bin: string;
  readonly home: string;
  env(extra?: Record<string, string>): NodeJS.ProcessEnv;
  dispose(): void;
}

export interface Stub {
  calls(): string[][];
  lastEnvironment(): Record<string, string>;
  exitWith(status: number): void;
}

export const writeExecutable = (path: string, body: string): void => {
  writeFileSync(path, `#!/usr/bin/env bash\n${body}\n`);
  chmodSync(path, 0o755);
};

export const createSandbox = (prefix: string): Sandbox => {
  const dir = mkdtempSync(join(resolve(tmpdir()), prefix));
  const bin = join(dir, "bin");
  const home = join(dir, "home");
  mkdirSync(bin);
  mkdirSync(home);
  return {
    dir,
    bin,
    home,
    env: (extra = {}) => ({
      PATH: `${bin}:${process.env.PATH ?? ""}`,
      HOME: home,
      TMPDIR: home,
      ...extra,
    }),
    dispose: () => {
      rmSync(dir, { recursive: true, force: true });
    },
  };
};

const parseEnvironment = (text: string): Record<string, string> =>
  Object.fromEntries(
    text
      .split("\0")
      .filter((entry) => entry.includes("="))
      .map((entry) => [entry.slice(0, entry.indexOf("=")), entry.slice(entry.indexOf("=") + 1)]),
  );

const parseCalls = (text: string): string[][] => {
  const tokens = text.split("\0").slice(0, -1);
  const calls: string[][] = [];
  for (let at = 0; at < tokens.length;) {
    const count = Number(tokens[at]);
    calls.push(tokens.slice(at + 1, at + 1 + count));
    at += 1 + count;
  }
  return calls;
};

export const installStub = (sandbox: Sandbox, name: string): Stub => {
  const record = join(sandbox.dir, `${name}.calls`);
  const environment = join(sandbox.dir, `${name}.env`);
  const status = join(sandbox.dir, `${name}.status`);
  writeExecutable(
    join(sandbox.bin, name),
    [
      `printf '%s\\0' "$#" "$@" >>'${record}'`,
      `env -0 >'${environment}'`,
      `exit "$(cat '${status}' 2>/dev/null || echo 0)"`,
    ].join("\n"),
  );
  return {
    calls: () => (existsSync(record) ? parseCalls(readFileSync(record, "utf8")) : []),
    lastEnvironment: () => parseEnvironment(readFileSync(environment, "utf8")),
    exitWith: (code) => {
      writeFileSync(status, String(code));
    },
  };
};
