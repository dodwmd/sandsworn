import { describe, expect, it } from "vitest";
import {
  hasSkillFile,
  missingPaths,
  skillDirectories,
  skillText,
  unknownMakeTargets,
} from "./helpers/skillFiles";

const SPECKIT = [
  "speckit-analyze",
  "speckit-checklist",
  "speckit-clarify",
  "speckit-constitution",
  "speckit-converge",
  "speckit-implement",
  "speckit-plan",
  "speckit-specify",
  "speckit-tasks",
];
const EXEMPT = [...SPECKIT, "cleanup-agents"];
const WHEN = /\bUse (?:when|after|before|while)\b/;

const REQUIRED: Record<string, string[]> = {
  "merge-state": [
    "the APPROVE sha is an ancestor of the new head, the new commits are only a clean merge of `origin/main`",
    "git merge-base --is-ancestor <qa-sha> <head>",
    "git rev-list --first-parent --no-merges <qa-sha>..<head>",
    "git merge-base --is-ancestor <merge>^2 origin/main",
    "git show --remerge-diff --format=%h <merge>",
    "`<qa-sha>` equals `<head>`",
    "a fresh QA round is needed",
    "no QA comment: not approved",
    "still 128 after a fetch: not approved",
    "--match-head-commit <head>",
    "no admin override",
  ],
  "add-unit": [
    "APPEND the entry at the end",
    "the `produces` array",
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
    "`git merge origin/main` only",
    "expectGolden",
    "alone",
  ],
  "run-affected-tests": ["Never raise a test timeout", "`make ci`", "run_in_background"],
};

const checked = (): string[] => skillDirectories().filter((name) => !EXEMPT.includes(name));

describe("project skills", () => {
  it("has a SKILL.md in every skill directory", () => {
    expect(skillDirectories().filter((name) => !hasSkillFile(name))).toEqual([]);
  });

  it("pins the exempt skills and finds the project skills", () => {
    const found = skillDirectories();
    expect(EXEMPT.filter((name) => !found.includes(name))).toEqual([]);
    expect(checked().sort()).toEqual(expect.arrayContaining(Object.keys(REQUIRED).sort()));
  });

  it.each(skillDirectories())("%s has frontmatter naming its directory", (name) => {
    const text = skillText(name);
    expect(text).toMatch(new RegExp(`^---\\nname: "${name}"\\ndescription: ".{20,}"\\n`));
  });

  it.each(checked())("%s says when to use it", (name) => {
    expect(skillText(name)).toMatch(new RegExp(`description: "[^"]*${WHEN.source}`));
  });

  it.each(checked())("%s names only make targets that exist", (name) => {
    expect(unknownMakeTargets(skillText(name))).toEqual([]);
  });

  it.each(checked())("%s names only repo paths that exist", (name) => {
    expect(missingPaths(skillText(name))).toEqual([]);
  });

  it.each(Object.keys(REQUIRED))("%s keeps its required rule text", (name) => {
    const text = skillText(name);
    expect((REQUIRED[name] ?? []).filter((phrase) => !text.includes(phrase))).toEqual([]);
  });
});
