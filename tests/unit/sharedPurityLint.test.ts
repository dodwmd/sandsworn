import { readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { ESLint } from "eslint";

const SHARED_DIR = "src/shared";

const findSharedSourceFile = (): string => {
  const sources = readdirSync(SHARED_DIR)
    .filter((name) => name.endsWith(".ts"))
    .sort((a, b) => a.localeCompare(b));
  const first = sources.at(0);
  if (first === undefined) {
    throw new Error(`${SHARED_DIR} has no .ts file to lint against`);
  }
  return join(SHARED_DIR, first);
};

type RuleEntry = [number, ...unknown[]];
type Rules = Record<string, RuleEntry>;

const optionsOf = (entry: RuleEntry | undefined): unknown[] => entry?.slice(1) ?? [];

const isErrorLevel = (entry: RuleEntry | undefined): boolean => entry?.[0] === 2;

describe("eslint purity rules cover src/shared", () => {
  let rules: Rules;

  beforeAll(async () => {
    const config = await new ESLint().calculateConfigForFile(findSharedSourceFile());
    rules = (config as { rules?: Rules } | undefined)?.rules ?? {};
  });

  const restrictedProperties = (): string[] =>
    optionsOf(rules["no-restricted-properties"]).map((o) => {
      const { object, property } = o as { object: string; property: string };
      return `${object}.${property}`;
    });

  it("restricts wall-clock and random properties as errors", () => {
    expect(isErrorLevel(rules["no-restricted-properties"])).toBe(true);
    expect(restrictedProperties()).toEqual(
      expect.arrayContaining(["Math.random", "Date.now", "performance.now"]),
    );
  });

  it("restricts DOM globals as errors", () => {
    expect(isErrorLevel(rules["no-restricted-globals"])).toBe(true);
    expect(optionsOf(rules["no-restricted-globals"])).toEqual(
      expect.arrayContaining(["window", "document", "localStorage"]),
    );
  });

  it("restricts render, ui, game and babylon imports as errors", () => {
    expect(isErrorLevel(rules["no-restricted-imports"])).toBe(true);
    expect(JSON.stringify(optionsOf(rules["no-restricted-imports"]))).toEqual(
      expect.stringContaining("@babylonjs/*"),
    );
  });
});
