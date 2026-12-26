import { readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { ESLint } from "eslint";

const SHARED_DIR = "src/shared";
const SLOW_FIRST_LINT_MS = 60_000;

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

describe("eslint purity rules cover src/shared", { timeout: SLOW_FIRST_LINT_MS }, () => {
  let eslint: ESLint;
  let filePath: string;

  beforeAll(() => {
    eslint = new ESLint();
    filePath = findSharedSourceFile();
  });

  const lintShared = async (source: string): Promise<string[]> => {
    const [result] = await eslint.lintText(source, { filePath });
    return result.messages.map((m) => m.ruleId ?? "");
  };

  it("accepts plain constants", async () => {
    expect(await lintShared("export const A = 1 as const;\n")).toEqual([]);
  });

  it("rejects Math.random", async () => {
    expect(await lintShared("export const r = Math.random();\n")).toContain(
      "no-restricted-properties",
    );
  });

  it("rejects Date.now", async () => {
    expect(await lintShared("export const t = Date.now();\n")).toContain(
      "no-restricted-properties",
    );
  });

  it("rejects DOM globals", async () => {
    expect(await lintShared("export const w = document.body.clientWidth;\n")).toContain(
      "no-restricted-globals",
    );
  });
});
