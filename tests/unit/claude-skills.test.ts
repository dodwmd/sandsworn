import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT } from "./helpers/claudeHookHarness";
import { commandProblem, commandsIn, proseProblems } from "./helpers/skillCommands";

const PROJECT_SKILLS = [
  "merge-state",
  "add-unit",
  "add-level",
  "golden-update",
  "run-affected-tests",
];
const UNCHECKED_COMMANDS = /^(?:speckit-|cleanup-agents$)/;
const ROOTS = "scripts|src|tests|docs|assets|specs|\\.claude|\\.specify|\\.github";
const PATH = new RegExp(`(?<![\\w/])(?:${ROOTS})/[\\w./-]*\\w(?![<\\w/-]|\\.\\w)`, "g");
const FILE_SPAN = /^[\w./<>-]+$/;

const REQUIRED: Record<string, string[]> = {
  "merge-state": [
    "`<qa-sha>` equals `<head>`",
    "git merge-base --is-ancestor <qa-sha> <head>",
    "git rev-list --first-parent --no-merges <qa-sha>..<head>",
    "git rev-list --merges --first-parent <qa-sha>..<head>",
    "git show --remerge-diff --format=%h <merge>",
    "a fresh QA round is needed",
    "--match-head-commit <head>",
    "no admin override",
  ],
  "add-unit": [
    "APPEND the entry at the end",
    "`produces`",
    "createDefLookup",
    "`opposite`",
    "roster.ts",
  ],
  "add-level": [
    "extensionContent.ts",
    "Refs #647",
    "`opposite`",
    "`objective`",
    "[...story01, ...storyNew]",
  ],
  "golden-update": [
    "never edit it by hand",
    "guard-edits",
    "refuses a dirty tree",
    "refuses to run when `CI` is set",
    "alone",
    "git merge origin/main",
    "expectGolden",
  ],
  "run-affected-tests": ["Never raise a test timeout", "`make ci`", "run_in_background"],
};

const read = (path: string): string => readFileSync(join(ROOT, path), "utf8");
const skillNames = (): string[] =>
  readdirSync(join(ROOT, ".claude/skills")).filter((name) =>
    existsSync(join(ROOT, ".claude/skills", name, "SKILL.md")),
  );
const skill = (name: string): string => read(`.claude/skills/${name}/SKILL.md`);
const checked = (): string[] => skillNames().filter((name) => !UNCHECKED_COMMANDS.test(name));

function missingPaths(text: string): string[] {
  const bare = [...text.matchAll(PATH)].map((match) => match[0]);
  const spans = [...text.matchAll(/`([^`\n]+)`/g)]
    .map((match) => match[1])
    .filter((span) => FILE_SPAN.test(span) && (span.includes("/") || /\.\w+$/.test(span)))
    .filter((span) => !span.startsWith("origin/"))
    .map((span) => (span.includes("<") ? dirname(span.slice(0, span.indexOf("<"))) : span));
  return [...bare, ...spans].filter((path) => !existsSync(join(ROOT, path)));
}

describe("project skills", () => {
  it("includes the five project skills", () => {
    expect(skillNames()).toEqual(expect.arrayContaining(PROJECT_SKILLS));
  });

  it.each(skillNames())("%s has frontmatter naming its directory", (name) => {
    const pattern = new RegExp(`^---\\nname: "${name}"\\ndescription: ".{20,}"\\n`);
    expect(skill(name)).toMatch(pattern);
  });

  it.each(checked())("%s uses only allowed commands", (name) => {
    const problems = commandsIn(skill(name)).flatMap((command) => {
      const problem = commandProblem(command, name);
      return problem ? [`${command}: ${problem}`] : [];
    });
    expect(problems).toEqual([]);
  });

  it.each(checked())("%s writes no command or flag outside code spans", (name) => {
    expect(proseProblems(skill(name))).toEqual([]);
  });

  it.each(checked())("%s names only files that exist", (name) => {
    expect(missingPaths(skill(name))).toEqual([]);
  });

  it.each(Object.keys(REQUIRED))("%s keeps its required rule text", (name) => {
    const text = skill(name);
    expect((REQUIRED[name] ?? []).filter((phrase) => !text.includes(phrase))).toEqual([]);
  });
});
