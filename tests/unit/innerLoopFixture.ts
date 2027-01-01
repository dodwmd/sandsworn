import { spawnSync } from "node:child_process";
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
import { availableParallelism, tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach } from "vitest";

const SCRIPTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../scripts");
const SCRIPT_NAMES = [
  "changed-files.sh",
  "lint-changed.sh",
  "test-changed.sh",
  "watch.sh",
  "vitest-slot.sh",
  "vitest-workers.sh",
  "slot.sh",
];

interface Fixture {
  dir: string;
  repo: string;
  fork: string;
  upstream: string;
}

export const fx: Fixture = { dir: "", repo: "", fork: "", upstream: "" };

const IDENTITY = {
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@t",
  GIT_AUTHOR_DATE: "2020-01-01T00:00:00Z",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@t",
  GIT_COMMITTER_DATE: "2020-01-01T00:00:00Z",
};

const assertInsideFixture = (cwd: string): void => {
  if (fx.dir === "" || !resolve(cwd).startsWith(fx.dir + sep)) {
    throw new Error(`refusing to run outside the fixture directory: ${cwd}`);
  }
};

export const findOnPath = (tool: string): string => {
  const dirs = (process.env.PATH ?? "").split(":");
  const found = dirs.map((dir) => join(dir, tool)).find((candidate) => existsSync(candidate));
  if (found === undefined) throw new Error(`${tool} is not on PATH`);
  return found;
};

export const git = (...args: string[]): string => {
  assertInsideFixture(fx.repo);
  const result = spawnSync(findOnPath("git"), args, {
    cwd: fx.repo,
    env: buildEnv({}, 0),
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} exited ${String(result.status)}: ${result.stderr}`);
  }
  return result.stdout.trim();
};

const contentOf = (file: string): string =>
  Array.from({ length: 30 }, (_, line) => `${file} line ${String(line)}`).join("\n") + "\n";

export const write = (file: string, text = contentOf(file)): void => {
  writeFileSync(join(fx.repo, file), text);
};

const installScripts = (repo: string, dir: string): void => {
  mkdirSync(join(repo, "scripts"), { recursive: true });
  for (const name of SCRIPT_NAMES) {
    copyFileSync(join(SCRIPTS, name), join(repo, "scripts", name));
    chmodSync(join(repo, "scripts", name), 0o755);
  }
  writeFileSync(join(dir, "holder.sh"), HOLDER);
  chmodSync(join(dir, "holder.sh"), 0o755);
  mkdirSync(join(dir, "bin"));
  writeFileSync(join(dir, "bin/pnpm"), '#!/bin/sh\necho "$@"\nexit "${PNPM_STATUS:-0}"\n');
  chmodSync(join(dir, "bin/pnpm"), 0o755);
};

const buildHistory = (): void => {
  mkdirSync(join(fx.repo, "src"));
  write("src/old.ts");
  write("src/shared.ts");
  write("src/gone.ts");
  write("README.md");
  git("init", "-q", "-b", "main");
  git("add", ".");
  git("commit", "-q", "-m", "base");
  fx.fork = git("rev-parse", "HEAD");
  if (!/^[0-9a-f]{40}$/.test(fx.fork)) throw new Error(`fork point is not a commit: ${fx.fork}`);
  git("switch", "-q", "-c", "upstream");
  write("src/upstream.ts");
  write("src/shared.ts", "upstream\n");
  git("add", ".");
  git("commit", "-q", "-m", "upstream");
  fx.upstream = git("rev-parse", "HEAD");
  git("update-ref", "refs/remotes/origin/main", fx.upstream);
  git("switch", "-q", "-c", "feature", fx.fork);
  write("src/branch.ts");
  git("add", ".");
  git("commit", "-q", "-m", "branch");
};

export interface Settings {
  SANDSWORN_VITEST_SLOTS?: string;
  SANDSWORN_WATCH_SLOTS?: string;
  SANDSWORN_SLOT_WAIT_S?: string;
  CI?: string;
  LC_ALL?: string;
}

interface Options {
  env?: Settings;
  args?: string[];
  hold?: string[];
  pnpmStatus?: number;
}

interface Result {
  out: string;
  err: string;
  status: number | null;
}

export const NON_DEFAULTS: Settings = {
  SANDSWORN_VITEST_SLOTS: "3",
  SANDSWORN_WATCH_SLOTS: "2",
  SANDSWORN_SLOT_WAIT_S: "0",
};
const SETTING_NAMES = [
  "SANDSWORN_VITEST_SLOTS",
  "SANDSWORN_WATCH_SLOTS",
  "SANDSWORN_SLOT_WAIT_S",
  "CI",
  "LC_ALL",
] as const;
const HOLDER = `#!/usr/bin/env bash
for name in $HELD; do
  exec {fd}<>"$XDG_RUNTIME_DIR/sandsworn-slots/$name"
  flock -n "$fd" || exit 99
done
exec "$@"
`;

const buildEnv = (settings: Settings, pnpmStatus: number): NodeJS.ProcessEnv => {
  const chosen = SETTING_NAMES.map((name): [string, string | undefined] => [
    name,
    name in settings ? settings[name] : NON_DEFAULTS[name],
  ]);
  const defined = chosen.filter((entry) => entry[1] !== undefined);
  return {
    ...Object.fromEntries(defined),
    PATH: `${join(fx.dir, "bin")}:${process.env.PATH ?? ""}`,
    ...IDENTITY,
    HOME: join(fx.dir, "home"),
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "/dev/null",
    TMPDIR: fx.dir,
    XDG_RUNTIME_DIR: fx.dir,
    HELD: "",
    PNPM_STATUS: String(pnpmStatus),
  };
};

export const run = (script: string, options: Options = {}): Result => {
  assertInsideFixture(fx.repo);
  const env = buildEnv(options.env ?? {}, options.pnpmStatus ?? 0);
  env.HELD = (options.hold ?? []).join(" ");
  mkdirSync(join(fx.dir, "sandsworn-slots"), { recursive: true });
  const result = spawnSync(
    join(fx.dir, "holder.sh"),
    [join(fx.repo, "scripts", script), ...(options.args ?? [])],
    { cwd: fx.repo, env, encoding: "utf8" },
  );
  return { out: result.stdout, err: result.stderr, status: result.status };
};

export const cpus = (): number => availableParallelism();
export const share = (slots: number): number => Math.max(1, Math.floor(cpus() / slots));
const lockText = (name: string): string => {
  const file = join(fx.dir, "sandsworn-slots", name);
  return existsSync(file) ? readFileSync(file, "utf8") : "";
};
export const slotTaken = (name: string): boolean => lockText(name).startsWith("pid ");

export const useFixture = (): void => {
  beforeEach(() => {
    const dir = mkdtempSync(join(tmpdir(), "inner-loop-"));
    Object.assign(fx, { dir, repo: join(dir, "repo"), fork: "", upstream: "" });
    mkdirSync(fx.repo);
    mkdirSync(join(dir, "home"));
    installScripts(fx.repo, dir);
    buildHistory();
  });

  afterEach(() => {
    rmSync(fx.dir, { recursive: true, force: true });
  });
};
