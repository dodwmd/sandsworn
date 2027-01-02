import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "../..");
const RETURN_TYPE_RULE = "@typescript-eslint/explicit-function-return-type";

const readJson = (name: string): Record<string, unknown> =>
  JSON.parse(readFileSync(resolve(ROOT, name), "utf8")) as Record<string, unknown>;

const eslint = new ESLint({ cwd: ROOT });

describe(".claude under the quality gate", () => {
  it.each([
    [".claude/hooks/guard-edits.mjs", true],
    [".claude/hooks/readHookInput.mjs", true],
    [".claude/worktrees/agent-x/src/a.ts", true],
    [".claude/agents/probe.ts", false],
    [".claude/skills/probe.ts", false],
  ])("ESLint ignores %s: %s", async (path, ignored) => {
    expect(await eslint.isPathIgnored(resolve(ROOT, path))).toBe(ignored);
  });

  it("keeps the return type rule on for source files", async () => {
    const config = (await eslint.calculateConfigForFile(resolve(ROOT, "src/sim/fixed.ts"))) as {
      rules: Record<string, unknown[]>;
    };
    expect(config.rules[RETURN_TYPE_RULE]?.[0]).toBe(2);
  });

  it("does not switch the return type rule off for any file set", () => {
    const text = readFileSync(resolve(ROOT, "eslint.config.js"), "utf8");
    expect(text.match(new RegExp(`${RETURN_TYPE_RULE}.*off`, "g"))).toBeNull();
  });

  it("leaves only agent worktrees out of Prettier", () => {
    const lines = readFileSync(resolve(ROOT, ".prettierignore"), "utf8").split("\n");
    expect(lines).toContain(".claude/worktrees");
    expect(lines).not.toContain(".claude");
  });

  it("type-checks the hook scripts", () => {
    const tsconfig = readJson("tsconfig.json");
    const options = tsconfig["compilerOptions"] as Record<string, unknown>;
    expect(options["allowJs"]).toBe(true);
    expect(options["checkJs"]).toBe(true);
    expect(tsconfig["include"]).toContain(".claude/hooks");
  });

  it("dead-code-checks only the two hook entry points", () => {
    const knip = readJson("knip.json");
    expect(knip["entry"]).toEqual(
      expect.arrayContaining([".claude/hooks/guard-edits.mjs", ".claude/hooks/format-edited.mjs"]),
    );
    expect(knip["entry"]).not.toContain(".claude/hooks/*.mjs");
    expect(knip["project"]).toContain(".claude/hooks/*.mjs");
  });

  it("scans the hook scripts for duplication", () => {
    expect(readJson(".jscpd.json")["path"]).toEqual(["src", ".claude/hooks"]);
  });

  it.each(["lint", "lint:fix"])("fails the %s script on a warning", (name) => {
    const scripts = readJson("package.json")["scripts"] as Record<string, string>;
    expect(scripts[name]).toContain("--max-warnings 0");
  });
});
