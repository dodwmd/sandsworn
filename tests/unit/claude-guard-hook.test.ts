import { mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { newDir, runHook, writeText, type HookRun } from "./helpers/claudeHookHarness";

const DIRECTIVE = "// eslint-disable-next-line no-console\n";

describe("guard-edits hook", () => {
  let root = "";

  const runGuard = (toolName: string, toolInput: Record<string, unknown>): HookRun =>
    runHook("guard-edits.mjs", {
      hook_event_name: "PreToolUse",
      tool_name: toolName,
      tool_input: toolInput,
    });

  const at = (relativePath: string): string => join(root, relativePath);

  beforeEach(() => {
    root = newDir("guard-");
    writeText(at("tests/golden/hashes.json"), "{}");
    writeText(at("src/plain.ts"), "export const a = 1;\n");
    writeText(at("src/flagged.ts"), `${DIRECTIVE}export const a = 1;\n`);
    symlinkSync(at("tests/golden/hashes.json"), at("alias.json"));
  });

  it.each([
    ["Write", "tests/golden/hashes.json"],
    ["Write", "tests/golden//hashes.json"],
    ["Write", "tests/golden/../golden/hashes.json"],
    ["Write", "alias.json"],
    ["Write", "tests/golden/new/../hashes.json"],
    ["Edit", "tests/golden/hashes.json"],
  ])("blocks %s of %s", (toolName, path) => {
    const run = runGuard(toolName, { file_path: at(path), content: "{}", old_string: "{}" });
    expect(run.status).toBe(2);
    expect(run.stderr).toContain("make golden-update");
    expect(run.stdout).toBe("");
  });

  it("blocks a new hashes.json written through a symlink to its directory", () => {
    const tree = newDir("linked-");
    mkdirSync(join(tree, "tests/golden"), { recursive: true });
    symlinkSync(join(tree, "tests/golden"), join(tree, "golden-link"));
    const run = runGuard("Write", { file_path: join(tree, "golden-link/hashes.json") });
    expect(run.status).toBe(2);
    expect(run.stderr).toContain("make golden-update");
  });

  it("blocks a Write of a hashes.json whose directory does not exist yet", () => {
    const run = runGuard("Write", {
      file_path: join(newDir("fresh-"), "tests/golden/hashes.json"),
    });
    expect(run.status).toBe(2);
  });

  it.each([
    ["Write", "src/new.ts", { content: `${DIRECTIVE}const a = 1;\n` }],
    ["Write", "src/plain.ts", { content: `${DIRECTIVE}export const a = 1;\n` }],
    ["Write", "src/flagged.ts", { content: `${DIRECTIVE}${DIRECTIVE}export const a = 1;\n` }],
    ["Edit", "src/plain.ts", { old_string: "a = 1", new_string: "a = 2; // eslint-disable-line" }],
    ["Edit", "src/flagged.ts", { old_string: "a = 1", new_string: `a = 1;\n${DIRECTIVE}` }],
    [
      "Edit",
      "src/plain.ts",
      { old_string: "export", new_string: "/* eslint-disable */", replace_all: true },
    ],
    ["Edit", "src/plain.ts", { old_string: "", new_string: DIRECTIVE }],
  ])("blocks %s of %s that adds a disable directive", (toolName, path, change) => {
    const run = runGuard(toolName, { file_path: at(path), ...change });
    expect(run.status).toBe(2);
    expect(run.stderr).toContain("Never disable a lint rule");
  });

  it.each([
    ["Write", "src/plain.ts", { content: "export const a = 2;\n" }],
    ["Write", "src/flagged.ts", { content: `${DIRECTIVE}export const a = 1;\n` }],
    ["Write", "src/flagged.ts", { content: "export const a = 1;\n" }],
    ["Write", "tests/golden/other.json", { content: "{}" }],
    ["Write", "mytests/golden/hashes.json", { content: "{}" }],
    ["Write", "tests/golden/hashes.json.bak", { content: "{}" }],
    ["Edit", "src/plain.ts", { old_string: "a = 1", new_string: "a = 2" }],
    ["Edit", "src/flagged.ts", { old_string: "a = 1", new_string: "a = 2" }],
    ["Edit", "src/flagged.ts", { old_string: DIRECTIVE, new_string: "" }],
    ["Edit", "docs/notes.md", { old_string: "a", new_string: "no lint disabling" }],
  ])("allows %s of %s", (toolName, path, change) => {
    const run = runGuard(toolName, { file_path: at(path), ...change });
    expect(run).toEqual({ status: 0, stdout: "", stderr: "" });
  });

  it("blocks a replace_all that joins the pieces of a directive", () => {
    const file = writeText(at("src/split.ts"), "x eslint-disxable\n");
    const run = runGuard("Edit", {
      file_path: file,
      old_string: "x",
      new_string: "",
      replace_all: true,
    });
    expect(run.status).toBe(2);
  });

  it.each([["Bash"], ["Read"], ["NotebookEdit"]])("ignores the %s tool", (toolName) => {
    const run = runGuard(toolName, { command: "echo hashes.json", notebook_path: at("a.ipynb") });
    expect(run.status).toBe(0);
  });

  it.each([[""], ["not json"], ["null"], ["[]"], ["7"]])(
    "fails closed on input %j that is not a JSON object",
    (raw) => {
      const run = runHook("guard-edits.mjs", raw);
      expect(run.status).toBe(2);
      expect(run.stderr).toContain("not a JSON object");
    },
  );

  it.each([[[DIRECTIVE]], [{ text: DIRECTIVE }], [7]])(
    "fails closed on a Write whose content is %j",
    (content) => {
      const run = runGuard("Write", { file_path: at("src/plain.ts"), content });
      expect(run.status).toBe(2);
      expect(run.stderr).toContain("content is not text");
    },
  );

  it.each([[{}], [{ file_path: 7 }]])("fails closed on an edit with tool_input %j", (toolInput) => {
    expect(runGuard("Write", toolInput).status).toBe(2);
  });
});
