import { beforeAll, describe, expect, it } from "vitest";
import { lintPurity, warmUpPurityLint } from "./support/purityLint";

const WARM_UP_TIMEOUT_MS = 30_000;

beforeAll(warmUpPurityLint, WARM_UP_TIMEOUT_MS);

const PURE_LAYERS = ["src/shared", "src/sim", "src/ai"];

const filePathIn = (layer: string): string => `${layer}/purityProbe.ts`;

const VIOLATING_SNIPPET = `
import "@babylonjs/core";
import "../render/x";
import "../ui/x";
import "../game/x";
import "../worker/x";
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
  ["no-restricted-imports", "'../worker/x'"],
  ["no-restricted-properties", "Math.random"],
  ["no-restricted-properties", "Date.now"],
  ["no-restricted-properties", "performance.now"],
  ["no-restricted-globals", "'document'"],
  ["no-restricted-globals", "'window'"],
  ["no-restricted-globals", "'localStorage'"],
] as const;

const SIM_IMPORT = ["no-restricted-imports", "'../sim/x'"] as const;
const WORKER_VIOLATIONS = `
import "@babylonjs/core";
import "../render/x";
import "../ui/x";
export const violations = [Math.random(), Date.now(), document, window, localStorage];
`;
const WORKER_ALLOWED = ["'../game/x'", "'../worker/x'", "performance.now"];
const WORKER_EXPECTED = EXPECTED.filter(([, fragment]) => !WORKER_ALLOWED.includes(fragment));

async function reportedAs(
  snippet: string,
  path: string,
): Promise<{ severe: boolean; found: (string | null)[][] }> {
  const messages = await lintPurity(snippet, path);
  return {
    severe: messages.every((m) => m.severity === 2),
    found: messages.map((m) => [m.ruleId, m.message]),
  };
}

function expectReported(
  found: (string | null)[][],
  expected: readonly (readonly [string, string])[],
): void {
  expect(found).toHaveLength(expected.length);
  for (const [ruleId, fragment] of expected) {
    expect(found.some(([id, text]) => id === ruleId && text?.includes(fragment))).toBe(true);
  }
}

describe.each(PURE_LAYERS)("purity rules in %s", (layer) => {
  it("reports each forbidden import, clock, random and DOM global as an error", async () => {
    const { severe, found } = await reportedAs(VIOLATING_SNIPPET, filePathIn(layer));
    expect(severe).toBe(true);
    expectReported(found, EXPECTED);
  });

  it("accepts pure code", async () => {
    const messages = await lintPurity("export const ANSWER = 42;\n", filePathIn(layer));
    expect(messages).toEqual([]);
  });
});

describe("ai may not import the sim", () => {
  it("reports an import from the sim as an error", async () => {
    const { severe, found } = await reportedAs('import "../sim/x";\n', filePathIn("src/ai"));
    expect(severe).toBe(true);
    expectReported(found, [SIM_IMPORT]);
  });

  it("leaves the sim free to import from the sim", async () => {
    const messages = await lintPurity('import "../sim/x";\n', filePathIn("src/sim"));
    expect(messages).toEqual([]);
  });

  it.each(["../data/x", "../shared/x"])("allows ai to import %s", async (specifier) => {
    const messages = await lintPurity(`import "${specifier}";\n`, filePathIn("src/ai"));
    expect(messages).toEqual([]);
  });
});

describe("purity rules in src/worker", () => {
  it("reports render, ui, Babylon, DOM, randomness and wall-clock use as errors", async () => {
    const { severe, found } = await reportedAs(WORKER_VIOLATIONS, filePathIn("src/worker"));
    expect(severe).toBe(true);
    expectReported(found, WORKER_EXPECTED);
  });

  it("allows the sim, game protocol and the injected performance clock", async () => {
    const snippet = `import "../sim/x";\nimport "../game/x";\nexport const t = performance.now();\n`;
    expect(await lintPurity(snippet, filePathIn("src/worker"))).toEqual([]);
  });
});
