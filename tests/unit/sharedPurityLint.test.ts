import { describe, expect, it } from "vitest";
import { ESLint } from "eslint";

const lintShared = async (source: string): Promise<string[]> => {
  const eslint = new ESLint();
  const [result] = await eslint.lintText(source, { filePath: "src/shared/fogState.ts" });
  return result.messages.map((m) => m.ruleId ?? "");
};

const SLOW_FIRST_LINT_MS = 60_000;

describe("eslint purity rules cover src/shared", { timeout: SLOW_FIRST_LINT_MS }, () => {
  it("accepts plain constants", async () => {
    expect(await lintShared("export const A = 1 as const;\n")).toEqual([]);
  });

  it("rejects Math.random", async () => {
    expect(await lintShared("export const r = Math.random();\n")).toContain(
      "no-restricted-properties",
    );
  });

  it("rejects DOM globals", async () => {
    expect(await lintShared("export const w = document.body.clientWidth;\n")).toContain(
      "no-restricted-globals",
    );
  });
});
