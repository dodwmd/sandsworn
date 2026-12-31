import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const SCRIPT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../.claude/skills/cleanup-agents/orphans.sh",
);
const FIXTURE = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures/orphans-repo.sh");
const BLOCK = 'exec 3<>"$FIFO"; read -u 3';

const root = mkdtempSync(join(tmpdir(), "orphans-"));
const repo = join(root, "repo");
const worktrees = join(repo, ".claude", "worktrees");
const bin = join(root, "bin");
const fifo = join(root, "fifo");
const started: number[] = [];
const fakePids = new Map<string, number>();

const fixture = (...args: string[]): void => {
  execFileSync(FIXTURE, [args[0] ?? "", root, ...args.slice(1)], { stdio: "ignore" });
};

const sleepMs = (ms: number): Promise<void> =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

const waitFor = async (path: string): Promise<void> => {
  for (let i = 0; i < 100 && !existsSync(path); i++) await sleepMs(50);
  if (!existsSync(path)) throw new Error(`fake never became ready: ${path}`);
};

const fakeCommand = (label: string, binary: string, cwd: string): string => {
  const inner = `echo $$ > "${join(root, label)}.pid"; ${BLOCK}`;
  return `cd "${cwd}" && ( "${join(bin, binary)}" -c '${inner}' & ); touch "${join(root, label)}.ready"`;
};

const launch = async (
  label: string,
  launcher: string,
  script: string,
  stayAlive: boolean,
): Promise<void> => {
  const command = stayAlive ? `${script}; ${BLOCK}` : script;
  const child = spawn(join(bin, launcher), ["-c", command], {
    detached: true,
    stdio: "ignore",
    env: { ...process.env, FIFO: fifo },
  });
  child.unref();
  if (child.pid !== undefined) started.push(child.pid);
  await waitFor(join(root, `${label}.ready`));
  await waitFor(join(root, `${label}.pid`));
  const pid = Number(readFileSync(join(root, `${label}.pid`), "utf8").trim());
  started.push(pid);
  fakePids.set(label, pid);
};

const detached = (label: string, cwd: string, binary = "fake"): Promise<void> =>
  launch(label, "fake", fakeCommand(label, binary, cwd), false);

const killQuietly = (pid: number): void => {
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    return;
  }
};

const runScript = (): { status: number | null; lines: string[] } => {
  const result = spawnSync(SCRIPT, [], { cwd: repo, encoding: "utf8", timeout: 20000 });
  return { status: result.status, lines: result.stdout.split("\n") };
};

const rootLine = (lines: string[], label: string): string | undefined =>
  lines.find((line) => line.startsWith(`ROOT ${String(fakePids.get(label))} `));

describe("orphans.sh", () => {
  let output: { status: number | null; lines: string[] };

  beforeAll(async () => {
    fixture("setup");
    await launch("keep", "claude", fakeCommand("keep", "fake", join(worktrees, "agent-a")), true);
    await detached("leftover", join(worktrees, "agent-gone"));
    await detached("review", join(worktrees, "agent-locked", "src", "sim"));
    await detached("owner", repo);
    await detached("blender", join(worktrees, "agent-a"), "blender");
    await detached("spaced", join(worktrees, "agent-a"), "npm exec");
    await detached("sibling", join(root, "repo-sibling"));
    fixture("remove-worktree", "agent-gone");
    output = runScript();
  });

  afterAll(() => {
    started.forEach(killQuietly);
    rmSync(root, { recursive: true, force: true });
  });

  it("keeps a re-parented tree whose group leader is a live process", () => {
    expect(rootLine(output.lines, "keep")).toMatch(/^ROOT \d+ KEEP .* wt=agent-a /);
  });

  it("marks a tree whose worktree was deleted as a leftover", () => {
    expect(rootLine(output.lines, "leftover")).toMatch(/^ROOT \d+ LEFTOVER .*\(deleted\)/);
  });

  it("asks for review in an existing locked worktree, even from a subdirectory", () => {
    expect(rootLine(output.lines, "review")).toMatch(
      /^ROOT \d+ REVIEW .* wt=agent-locked locked pgid=/,
    );
  });

  it("never offers a tree in the main checkout for killing", () => {
    expect(rootLine(output.lines, "owner")).toMatch(/^ROOT \d+ OWNER .* wt=main-checkout /);
  });

  it("leaves out owner tools such as blender", () => {
    expect(rootLine(output.lines, "blender")).toBeUndefined();
  });

  it("lists a process whose name contains a space without failing", () => {
    expect(output.status).toBe(0);
    expect(rootLine(output.lines, "spaced")).toMatch(/^ROOT \d+ REVIEW .* wt=agent-a /);
  });

  it("leaves out a sibling directory that only shares the repo path prefix", () => {
    expect(rootLine(output.lines, "sibling")).toBeUndefined();
  });
});
