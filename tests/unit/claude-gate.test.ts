import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "../..");
const HOOK = resolve(ROOT, ".claude/hooks/readHookInput.mjs");

const eslint = new ESLint({
  cwd: ROOT,
  overrideConfig: { languageOptions: { parserOptions: { projectService: false, project: null } } },
  ruleFilter: ({ ruleId }) => ruleId === "no-console",
});

describe(".claude under the quality gate", () => {
  it.each([
    [".claude/hooks/guard-edits.mjs", false],
    [".claude/worktrees/agent-x/src/a.ts", true],
  ])("ESLint ignores %s: %s", async (path, ignored) => {
    expect(await eslint.isPathIgnored(resolve(ROOT, path))).toBe(ignored);
  });

  it("reports a lint error introduced in a hook script", async () => {
    const source = `${readFileSync(HOOK, "utf8")}\nconsole.log("probe");\n`;
    const [result] = await eslint.lintText(source, { filePath: HOOK });
    const ruleIds = result.messages.map((message) => message.ruleId);
    expect(ruleIds).toContain("no-console");
  });

  it("leaves only agent worktrees out of Prettier", () => {
    const lines = readFileSync(resolve(ROOT, ".prettierignore"), "utf8").split("\n");
    expect(lines).toContain(".claude/worktrees");
    expect(lines).not.toContain(".claude");
  });

  it("type-checks and dead-code-checks the hook scripts", () => {
    const tsconfig = readFileSync(resolve(ROOT, "tsconfig.json"), "utf8");
    const knip = readFileSync(resolve(ROOT, "knip.json"), "utf8");
    expect(tsconfig).toContain(".claude/hooks");
    expect(knip).toContain(".claude/hooks/*.mjs");
  });
});
