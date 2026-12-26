import { describe, expect, it } from "vitest";
import { lintPurity } from "./support/purityLint";

const LAYERS = ["src/shared", "src/sim", "src/ai"];

const filePathIn = (layer: string): string => `${layer}/purityProbe.ts`;

const VIOLATING_SNIPPET = `
import "@babylonjs/core";
import "../render/x";
import "../ui/x";
import "../game/x";
export const violations = [
  Math.random(),
  Date.now(),
  performance.now(),
  document,
  window,
  localStorage,
];
`;

const EXPECTED = [
  ["no-restricted-imports", "'@babylonjs/core'"],
  ["no-restricted-imports", "'../render/x'"],
  ["no-restricted-imports", "'../ui/x'"],
  ["no-restricted-imports", "'../game/x'"],
  ["no-restricted-properties", "Math.random"],
  ["no-restricted-properties", "Date.now"],
  ["no-restricted-properties", "performance.now"],
  ["no-restricted-globals", "'document'"],
  ["no-restricted-globals", "'window'"],
  ["no-restricted-globals", "'localStorage'"],
] as const;

describe.each(LAYERS)("purity rules in %s", (layer) => {
  it("reports each forbidden import, clock, random and DOM global as an error", async () => {
    const messages = await lintPurity(VIOLATING_SNIPPET, filePathIn(layer));
    expect(messages.every((m) => m.severity === 2)).toBe(true);
    const found = messages.map((m) => [m.ruleId, m.message]);
    expect(found).toHaveLength(EXPECTED.length);
    for (const [ruleId, fragment] of EXPECTED) {
      expect(found.some(([id, text]) => id === ruleId && text?.includes(fragment))).toBe(true);
    }
  });

  it("accepts pure code", async () => {
    const messages = await lintPurity("export const ANSWER = 42;\n", filePathIn(layer));
    expect(messages).toEqual([]);
  });
});
