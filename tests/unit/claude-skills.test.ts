import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT } from "./helpers/claudeHookHarness";

const SKILLS = ["merge-state", "add-unit", "add-level", "golden-update", "run-affected-tests"];
const LINT_OFF = ["eslint", "disable"].join("-");
const BANNED: RegExp[] = [
  /(^|\s)-f(\s|$)/,
  /--force/,
  /--admin/,
  /--no-verify/,
  /--yes/,
  /rm -rf/,
  /git clean/,
  /branch -D/,
  /\bkill\b/,
  /pkill/,
  /reset --hard/,
  /gh pr merge/,
  /git push/,
  /sed -i/,
  /unset CI/,
  new RegExp(LINT_OFF),
];
const REQUIRED: Record<string, string[]> = {
  "golden-update": ["guard-edits", "never edit it by hand", "make golden-update"],
  "merge-state": ["--is-ancestor", "--no-merges", "--remerge-diff", "git fetch origin\n"],
};
const PATH = /(?<![\w/])(?:scripts|src|tests|\.claude)\/[\w./-]*\w(?![<\w/-]|\.\w)/g;

const read = (path: string): string => readFileSync(join(ROOT, path), "utf8");
const skill = (name: string): string => read(`.claude/skills/${name}/SKILL.md`);
const makeTargets = (): string[] => {
  const line = /^TARGETS := (.*)$/m.exec(read("Makefile"));
  return line?.[1]?.split(" ") ?? [];
};

describe("project skills", () => {
  it.each(SKILLS)("%s is named, described and uses only Makefile targets", (name) => {
    const text = skill(name);
    expect(text).toMatch(new RegExp(`^---\\nname: "${name}"\\ndescription: ".+"\\n---\\n`));
    const used = [...text.matchAll(/\bmake ([\w-]+)/g)].map((match) => match[1]);
    const unknown = used.filter((target) => target !== "help" && !makeTargets().includes(target));
    expect(unknown).toEqual([]);
  });

  it.each(SKILLS)("%s names only files that exist", (name) => {
    const paths = [...skill(name).matchAll(PATH)].map((match) => match[0]);
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.filter((path) => !existsSync(join(ROOT, path)))).toEqual([]);
  });

  it.each(SKILLS)("%s contains no destructive or bypassing command", (name) => {
    const lines = skill(name).split("\n");
    const offered = BANNED.flatMap((banned) => lines.filter((line) => banned.test(line)));
    expect(offered).toEqual([]);
  });

  it.each(Object.keys(REQUIRED))("%s keeps its required rule text", (name) => {
    const text = skill(name);
    const missing = (REQUIRED[name] ?? []).filter((phrase) => !text.includes(phrase));
    expect(missing).toEqual([]);
  });
});
