import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { ROOT } from "./claudeHookHarness";

const SKILLS_DIR = ".claude/skills";
const SPAN = /`([^`\n]+)`/g;
const PATH_SPAN = /^[\w./<>-]+$/;
const ARGS = /ARGS="([^"]*)"/g;

const read = (path: string): string => readFileSync(join(ROOT, path), "utf8");

export function skillDirectories(): string[] {
  return readdirSync(join(ROOT, SKILLS_DIR), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

export const hasSkillFile = (name: string): boolean =>
  existsSync(join(ROOT, SKILLS_DIR, name, "SKILL.md"));

export const skillText = (name: string): string => read(`${SKILLS_DIR}/${name}/SKILL.md`);

export function makeTargets(): string[] {
  const line = /^TARGETS := (.*)$/m.exec(read("Makefile"));
  return [...(line?.[1] ?? "").split(" "), "help"];
}

function codeLines(text: string): string[] {
  const spans = [...text.matchAll(SPAN)].map((match) => match[1]);
  const fenced = text.split("```").filter((_, at) => at % 2 === 1);
  return [...spans, ...fenced.flatMap((block) => block.split("\n"))].map((line) => line.trim());
}

export function unknownMakeTargets(text: string): string[] {
  const known = makeTargets();
  return codeLines(text)
    .filter((line) => line.startsWith("make "))
    .map((line) => line.split(/\s+/)[1])
    .filter((target) => !known.includes(target));
}

function pathOf(span: string): string | undefined {
  const fileLike = span.includes("/") || /\.\w+$/.test(span);
  if (!PATH_SPAN.test(span) || !fileLike || span.startsWith("origin/")) return undefined;
  return span.includes("<") ? dirname(span.slice(0, span.indexOf("<"))) : span;
}

export function missingPaths(text: string): string[] {
  const inArgs = [...text.matchAll(ARGS)].flatMap((match) => match[1].split(" "));
  const spans = [...text.matchAll(SPAN)].map((match) => match[1]);
  return [...spans, ...inArgs]
    .map(pathOf)
    .filter((path): path is string => path !== undefined)
    .filter((path) => !existsSync(join(ROOT, path)));
}
