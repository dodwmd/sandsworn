import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT } from "./helpers/claudeHookHarness";

interface HookCommand {
  type: string;
  command: string;
  args?: string[];
  onFailure?: string;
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

const ALLOWED = [
  "Bash(gh pr view:*)",
  "Bash(gh pr list:*)",
  "Bash(gh pr diff:*)",
  "Bash(gh pr checks:*)",
  "Bash(gh issue list:*)",
  "Bash(gh issue view:*)",
  "Bash(git fetch)",
  "Bash(git fetch origin)",
  "Bash(git fetch origin main)",
  "Bash(git status)",
  "Bash(git status --short)",
  "Bash(git diff)",
  "Bash(git diff --stat)",
  "Bash(git diff --name-only)",
  "Bash(git diff origin/main...HEAD)",
  "Bash(git diff --stat origin/main...HEAD)",
  "Bash(git diff --name-only origin/main...HEAD)",
  "Bash(git worktree list)",
  "Bash(git worktree list --porcelain)",
  "Bash(make test)",
  "Bash(make test-fast)",
  "Bash(make test-slow)",
  "Bash(make test-changed)",
  "Bash(make lint-changed)",
  "Bash(make quality)",
  "Bash(make typecheck)",
  "Bash(make lint)",
  "Bash(make format-check)",
  "Bash(make deps)",
  "Bash(make dead)",
  "Bash(make dup)",
  "Bash(make overlap)",
];

const HOOK_TABLE = [
  [
    "PreToolUse",
    "Write|Edit",
    "node",
    ["${CLAUDE_PROJECT_DIR}/.claude/hooks/guard-edits.mjs"],
    "block",
  ],
  [
    "PostToolUse",
    "Write|Edit",
    "node",
    ["${CLAUDE_PROJECT_DIR}/.claude/hooks/format-edited.mjs"],
    undefined,
  ],
];

describe(".claude/settings.json", () => {
  const settings = JSON.parse(
    readFileSync(join(ROOT, ".claude/settings.json"), "utf8"),
  ) as Settings;

  it("has exactly the pinned keys and plugins", () => {
    expect(Object.keys(settings)).toEqual(["enabledPlugins", "permissions", "hooks"]);
    expect(Object.keys(settings.permissions)).toEqual(["allow"]);
    expect(settings.enabledPlugins).toEqual({
      "typescript-lsp@claude-plugins-official": true,
      "frontend-design@claude-plugins-official": true,
    });
  });

  it("allows exactly the pinned commands", () => {
    expect(settings.permissions.allow).toEqual(ALLOWED);
  });

  it("allows make targets that exist, by exact name", () => {
    const makefile = readFileSync(join(ROOT, "Makefile"), "utf8");
    const targets = /^TARGETS := (.*)$/m.exec(makefile)?.[1]?.split(" ") ?? [];
    const named = ALLOWED.filter((rule) => rule.startsWith("Bash(make ")).map(
      (rule) => /^Bash\(make ([a-z-]+)\)$/.exec(rule)?.[1],
    );
    expect(named.every((target) => target !== undefined && targets.includes(target))).toBe(true);
  });

  it("wires exactly the pinned hooks, in order, to scripts that exist", () => {
    const wired = Object.entries(settings.hooks).flatMap(([event, groups]) =>
      groups.flatMap((group) =>
        group.hooks.map((hook) => [event, group.matcher, hook.command, hook.args, hook.onFailure]),
      ),
    );
    expect(wired).toEqual(HOOK_TABLE);
    expect(
      Object.values(settings.hooks)
        .flat()
        .flatMap((group) => group.hooks.map((h) => h.type)),
    ).toEqual(["command", "command"]);
    for (const [, , , args] of HOOK_TABLE) {
      const script = (args as string[])[0]?.replace("${CLAUDE_PROJECT_DIR}", ROOT) ?? "";
      expect(existsSync(script)).toBe(true);
    }
  });
});
