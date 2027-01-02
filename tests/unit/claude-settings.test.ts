import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT } from "./helpers/claudeHookHarness";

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

const PROJECT_DIR = "${CLAUDE_PROJECT_DIR}";

const EXPECTED_SETTINGS = {
  enabledPlugins: {
    "typescript-lsp@claude-plugins-official": true,
    "frontend-design@claude-plugins-official": true,
  },
  permissions: { allow: ALLOWED },
  hooks: {
    PreToolUse: [
      {
        matcher: "Write|Edit",
        hooks: [
          {
            type: "command",
            command: "node",
            args: [`${PROJECT_DIR}/.claude/hooks/guard-edits.mjs`],
            onFailure: "block",
          },
        ],
      },
    ],
    PostToolUse: [
      {
        matcher: "Write|Edit",
        hooks: [
          {
            type: "command",
            command: "node",
            args: [`${PROJECT_DIR}/.claude/hooks/format-edited.mjs`],
          },
        ],
      },
    ],
  },
};

const settings: unknown = JSON.parse(readFileSync(join(ROOT, ".claude/settings.json"), "utf8"));

describe(".claude/settings.json", () => {
  it("equals the one pinned literal, key for key", () => {
    expect(settings).toStrictEqual(EXPECTED_SETTINGS);
  });

  it("allows make targets that exist, by exact name", () => {
    const makefile = readFileSync(join(ROOT, "Makefile"), "utf8");
    const targets = /^TARGETS := (.*)$/m.exec(makefile)?.[1]?.split(" ") ?? [];
    const named = ALLOWED.filter((rule) => rule.startsWith("Bash(make ")).map(
      (rule) => /^Bash\(make ([a-z-]+)\)$/.exec(rule)?.[1],
    );
    expect(named.every((target) => target !== undefined && targets.includes(target))).toBe(true);
  });

  it("wires hook scripts that exist", () => {
    const scripts = Object.values(EXPECTED_SETTINGS.hooks)
      .flat()
      .flatMap((group) => group.hooks.flatMap((hook) => hook.args));
    expect(scripts).toHaveLength(2);
    for (const script of scripts) {
      expect(existsSync(script.replace(PROJECT_DIR, ROOT))).toBe(true);
    }
  });
});
