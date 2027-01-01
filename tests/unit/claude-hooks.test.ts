import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

interface HookRun {
  status: number | null;
  stdout: string;
  stderr: string;
}

interface HookCommand {
  type: string;
  command: string;
}

interface HookGroup {
  matcher: string;
  hooks: HookCommand[];
}

interface Settings {
  enabledPlugins: Record<string, boolean>;
  permissions: { allow: string[] };
  hooks: Record<string, HookGroup[]>;
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const HOOKS = join(ROOT, ".claude/hooks");
const scratch = mkdtempSync(join(tmpdir(), "claude-hooks-"));
afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

const runHook = (script: string, input: unknown, env: Record<string, string> = {}): HookRun => {
  const stdin = typeof input === "string" ? input : JSON.stringify(input);
  const result = spawnSync(process.execPath, [join(HOOKS, script)], {
    input: stdin,
    encoding: "utf8",
    env: { PATH: dirname(process.execPath), HOME: scratch, ...env },
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
};

const preToolUse = (toolName: string, toolInput: Record<string, unknown>): unknown => ({
  hook_event_name: "PreToolUse",
  tool_name: toolName,
  tool_input: toolInput,
});

const runGuard = (toolName: string, toolInput: Record<string, unknown>): HookRun =>
  runHook("guard-edits.mjs", preToolUse(toolName, toolInput));

describe("guard-edits hook", () => {
  it.each([
    ["Write", { file_path: "/p/tests/golden/hashes.json", content: "{}" }],
    ["Edit", { file_path: "/p/tests/golden/hashes.json", old_string: "a", new_string: "b" }],
    ["Write", { file_path: "/p/src/a.ts", content: "// eslint-disable-next-line\nconst a = 1;\n" }],
    ["Edit", { file_path: "/p/src/a.ts", old_string: "a", new_string: "/* eslint-disable */ a" }],
    [
      "MultiEdit",
      {
        file_path: "/p/src/a.ts",
        edits: [
          { old_string: "a", new_string: "b" },
          { old_string: "c", new_string: "// eslint-disable-line\nc" },
        ],
      },
    ],
  ])("blocks %s %j with exit 2 and a reason on stderr", (toolName, toolInput) => {
    const run = runGuard(toolName, toolInput);
    expect(run.status).toBe(2);
    expect(run.stderr.length).toBeGreaterThan(0);
    expect(run.stdout).toBe("");
  });

  it.each([
    ["Write", { file_path: "/p/src/a.ts", content: "export const a = 1;\n" }],
    ["Write", { file_path: "/p/tests/golden/other.json", content: "{}" }],
    ["Edit", { file_path: "/p/src/a.ts", old_string: "a", new_string: "b" }],
    [
      "Edit",
      {
        file_path: "/p/src/a.ts",
        old_string: "// eslint-disable-line\na",
        new_string: "// eslint-disable-line\nb",
      },
    ],
    ["Edit", { file_path: "/p/docs/notes.md", old_string: "a", new_string: "no lint disabling" }],
  ])("allows %s %j", (toolName, toolInput) => {
    expect(runGuard(toolName, toolInput)).toEqual({ status: 0, stdout: "", stderr: "" });
  });

  it.each([["not json"], [""], ["null"], ["[]"], [JSON.stringify({ tool_name: "Bash" })]])(
    "allows unusable input %j without failing",
    (raw) => {
      expect(runHook("guard-edits.mjs", raw).status).toBe(0);
    },
  );
});

const FAKE_PRETTIER = `#!/bin/sh
printf '%s\\n' "$*" >> "$PRETTIER_LOG"
`;

describe("format-edited hook", () => {
  let project = "";
  let log = "";

  const runFormat = (filePath: unknown, env: Record<string, string> = {}): HookRun =>
    runHook(
      "format-edited.mjs",
      { hook_event_name: "PostToolUse", tool_name: "Edit", tool_input: { file_path: filePath } },
      { CLAUDE_PROJECT_DIR: project, PRETTIER_LOG: log, ...env },
    );

  const formatted = (): string[] =>
    existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [];

  const touch = (relativePath: string): string => {
    const path = join(project, relativePath);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, "export const a   = 1\n");
    return path;
  };

  beforeEach(() => {
    project = mkdtempSync(join(scratch, "project-"));
    log = join(project, "prettier.log");
    const bin = join(project, "node_modules/.bin");
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, "prettier"), FAKE_PRETTIER);
    chmodSync(join(bin, "prettier"), 0o755);
  });

  it.each(["src/sim/a.ts", "tests/unit/a.test.ts"])("formats %s from the project root", (rel) => {
    expect(runFormat(touch(rel))).toEqual({ status: 0, stdout: "", stderr: "" });
    expect(formatted()).toEqual([`--write --log-level warn ${rel}`]);
  });

  it.each(["docs/a.ts", "src/a.md", "README.md", "scripts/a.ts"])(
    "leaves %s alone and succeeds",
    (rel) => {
      expect(runFormat(touch(rel)).status).toBe(0);
      expect(formatted()).toEqual([]);
    },
  );

  it("leaves a file outside the project alone", () => {
    const outside = mkdtempSync(join(scratch, "outside-"));
    const file = join(outside, "src/a.ts");
    mkdirSync(dirname(file));
    writeFileSync(file, "x");
    expect(runFormat(file).status).toBe(0);
    expect(formatted()).toEqual([]);
  });

  it("does not follow a symlink out of the project", () => {
    const outside = mkdtempSync(join(scratch, "target-"));
    writeFileSync(join(outside, "a.ts"), "x");
    mkdirSync(join(project, "src"));
    symlinkSync(join(outside, "a.ts"), join(project, "src/link.ts"));
    expect(runFormat(join(project, "src/link.ts")).status).toBe(0);
    expect(formatted()).toEqual([]);
  });

  it.each([undefined, 7, "/nonexistent/src/a.ts"])("succeeds for file_path %j", (filePath) => {
    expect(runFormat(filePath).status).toBe(0);
    expect(formatted()).toEqual([]);
  });

  it("succeeds when the project has no prettier", () => {
    rmSync(join(project, "node_modules"), { recursive: true });
    expect(runFormat(touch("src/a.ts")).status).toBe(0);
  });

  it("succeeds on unusable input", () => {
    expect(runHook("format-edited.mjs", "not json", { CLAUDE_PROJECT_DIR: project }).status).toBe(
      0,
    );
  });
});

describe(".claude/settings.json", () => {
  const settings = JSON.parse(
    readFileSync(join(ROOT, ".claude/settings.json"), "utf8"),
  ) as Settings;

  it("keeps the enabled plugins", () => {
    expect(settings.enabledPlugins).toEqual({
      "typescript-lsp@claude-plugins-official": true,
      "frontend-design@claude-plugins-official": true,
    });
  });

  it("allows no wildcard make, no destructive target and no vitest or process command", () => {
    const forbidden = [
      /^Bash\(make \*/,
      /make (clean|clean-procs|clean-worktrees|golden-update|package|format|build|watch)[\s)]/,
      /vitest/,
      /pgrep|pkill|kill|ps /,
      /--yes/,
      /push|merge|publish/,
    ];
    for (const rule of settings.permissions.allow) {
      for (const pattern of forbidden) expect(rule).not.toMatch(pattern);
    }
  });

  it("allows only make targets that exist and no argument tail", () => {
    const makefile = readFileSync(join(ROOT, "Makefile"), "utf8");
    const targets = /^TARGETS := (.*)$/m.exec(makefile)?.[1].split(" ") ?? [];
    const makeRules = settings.permissions.allow.filter((rule) => rule.startsWith("Bash(make "));
    expect(makeRules.length).toBeGreaterThan(0);
    for (const rule of makeRules) {
      const target = /^Bash\(make ([a-z-]+)\)$/.exec(rule)?.[1] ?? "";
      expect(targets).toContain(target);
    }
  });

  it("wires each hook script that exists to its matcher", () => {
    const commands = Object.entries(settings.hooks).flatMap(([event, groups]) =>
      groups.flatMap((group) =>
        group.hooks.map((hook) => ({ event, matcher: group.matcher, ...hook })),
      ),
    );
    expect(commands.map((c) => [c.event, c.matcher, c.type])).toEqual([
      ["PreToolUse", "Write|Edit|MultiEdit", "command"],
      ["PostToolUse", "Write|Edit|MultiEdit", "command"],
    ]);
    for (const { command } of commands) {
      const script = /"\$CLAUDE_PROJECT_DIR\/(\.claude\/hooks\/[\w-]+\.mjs)"/.exec(command)?.[1];
      expect(existsSync(join(ROOT, script ?? "missing"))).toBe(true);
    }
  });
});
