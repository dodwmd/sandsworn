import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { join, relative } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { newDir, runHook, scratch, writeText, type HookRun } from "./helpers/claudeHookHarness";

const FAKE_PRETTIER = `#!/bin/sh
printf '%s|%s|%s\\n' "$0" "$PWD" "$*" >> "$PRETTIER_LOG"
`;

describe("format-edited hook", () => {
  let project = "";
  let log = "";

  const installPrettier = (tree: string): string => {
    const binary = join(tree, "node_modules/.bin/prettier");
    writeText(binary, FAKE_PRETTIER);
    chmodSync(binary, 0o755);
    return binary;
  };

  const runFormat = (
    filePath: unknown,
    overrides: { projectDir?: string; cwd?: string; spawnCwd?: string } = {},
  ): HookRun =>
    runHook(
      "format-edited.mjs",
      {
        hook_event_name: "PostToolUse",
        tool_name: "Edit",
        cwd: overrides.cwd ?? scratch,
        tool_input: { file_path: filePath },
      },
      { CLAUDE_PROJECT_DIR: overrides.projectDir ?? project, PRETTIER_LOG: log },
      overrides.spawnCwd,
    );

  const formatted = (): string[] =>
    existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [];

  const touch = (relativePath: string, tree = project): string =>
    writeText(join(tree, relativePath), "export const a   = 1\n");

  beforeEach(() => {
    project = newDir("project-");
    log = join(newDir("log-"), "prettier.log");
    installPrettier(project);
  });

  it.each(["src/sim/a.ts", "tests/unit/a.test.ts"])(
    "formats %s with the project prettier from the project root",
    (rel) => {
      expect(runFormat(touch(rel))).toEqual({ status: 0, stdout: "", stderr: "" });
      const binary = join(project, "node_modules/.bin/prettier");
      expect(formatted()).toEqual([`${binary}|${project}|--write --log-level warn ${rel}`]);
    },
  );

  it("formats an edit made in a worktree with that worktree's prettier and root", () => {
    const tree = join(project, ".claude/worktrees/agent-1");
    const binary = installPrettier(tree);
    const run = runFormat(touch("src/a.ts", tree), { cwd: tree });
    expect(run.status).toBe(0);
    expect(formatted()).toEqual([`${binary}|${tree}|--write --log-level warn src/a.ts`]);
  });

  it("formats a worktree file with a relative project directory and a relative spawn directory", () => {
    const tree = join(project, ".claude/worktrees/agent-1");
    const binary = installPrettier(tree);
    const file = touch("tests/a.test.ts", tree);
    runFormat(file, { projectDir: relative(scratch, project), spawnCwd: scratch });
    expect(formatted()).toEqual([`${binary}|${tree}|--write --log-level warn tests/a.test.ts`]);
  });

  it("formats with a relative project directory", () => {
    runFormat(touch("src/a.ts"), { projectDir: relative(scratch, project), spawnCwd: scratch });
    expect(formatted()).toHaveLength(1);
  });

  it("formats when the project directory is a symlink", () => {
    const link = join(newDir("link-"), "checkout");
    symlinkSync(project, link);
    runFormat(touch("src/a.ts"), { projectDir: link });
    expect(formatted()).toHaveLength(1);
  });

  it("does not treat a .claude/worktrees directory below another directory as a worktree", () => {
    installPrettier(join(project, ".claude/worktrees/w"));
    runFormat(touch("sub/.claude/worktrees/w/src/a.ts"));
    expect(formatted()).toEqual([]);
  });

  it.each([
    "docs/a.ts",
    "src/a.md",
    "src/a.tsx",
    "src/a.ts.bak",
    "README.md",
    "scripts/a.ts",
    ".claude/src/a.ts",
    ".claude/worktrees/src/a.ts",
    ".claude/worktrees/w/docs/a.ts",
    ".claude/worktrees/w/x/src/a.ts",
  ])("leaves %s alone and succeeds", (rel) => {
    expect(runFormat(touch(rel)).status).toBe(0);
    expect(formatted()).toEqual([]);
  });

  it("leaves a file outside the project alone", () => {
    const outside = newDir("outside-");
    expect(runFormat(touch("src/a.ts", outside)).status).toBe(0);
    expect(formatted()).toEqual([]);
  });

  it("does not follow a symlink out of the project", () => {
    const outside = newDir("target-");
    writeText(join(outside, "a.ts"), "x");
    mkdirSync(join(project, "src"));
    symlinkSync(join(outside, "a.ts"), join(project, "src/link.ts"));
    expect(runFormat(join(project, "src/link.ts")).status).toBe(0);
    expect(formatted()).toEqual([]);
  });

  it.each([undefined, 7, "/nonexistent/src/a.ts"])("succeeds for file_path %j", (filePath) => {
    expect(runFormat(filePath).status).toBe(0);
    expect(formatted()).toEqual([]);
  });

  it("does nothing when CLAUDE_PROJECT_DIR is not set, whatever the input cwd", () => {
    const file = touch("src/a.ts");
    const input = { cwd: project, tool_input: { file_path: file } };
    expect(runHook("format-edited.mjs", input, { PRETTIER_LOG: log }).status).toBe(0);
    expect(formatted()).toEqual([]);
  });

  it("succeeds when the project has no prettier", () => {
    rmSync(join(project, "node_modules"), { recursive: true });
    expect(runFormat(touch("src/a.ts")).status).toBe(0);
  });

  it.each([[""], ["not json"], ["null"]])("succeeds on input %j", (raw) => {
    expect(runHook("format-edited.mjs", raw, { CLAUDE_PROJECT_DIR: project }).status).toBe(0);
  });
});
