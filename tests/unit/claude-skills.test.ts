import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT } from "./helpers/claudeHookHarness";

const SKILLS = ["merge-state", "add-unit", "add-level", "golden-update", "run-affected-tests"];
const LINT_OFF = ["eslint", "disable"].join("-");
const DESTRUCTIVE = ["--yes", "--force", LINT_OFF, "reset --hard", "pkill", "gh pr merge"];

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
    const used = [...text.matchAll(/\bmake ([a-z][a-z-]*)/g)].map((match) => match[1]);
    expect(used.filter((target) => target !== "help" && !makeTargets().includes(target))).toEqual(
      [],
    );
  });

  it.each(SKILLS)("%s names only files that exist", (name) => {
    const paths = [...skill(name).matchAll(/`((?:scripts|src|tests|\.claude)\/[\w./-]+)`/g)];
    expect(paths.length).toBeGreaterThan(0);
    for (const [, path] of paths) expect(existsSync(join(ROOT, path))).toBe(true);
  });

  it.each(SKILLS)("%s offers no destructive command", (name) => {
    const lines = skill(name).split("\n");
    for (const banned of DESTRUCTIVE) {
      const offered = lines.filter((line) => line.includes(banned));
      expect(offered.filter((line) => !/never|do not|refuse/i.test(line))).toEqual([]);
    }
  });
});
