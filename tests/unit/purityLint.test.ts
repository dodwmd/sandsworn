import { createRequire } from "node:module";
import { beforeAll, describe, expect, it } from "vitest";
import { lintPurity, warmUpPurityLint } from "./support/purityLint";

beforeAll(warmUpPurityLint);

const { NONDETERMINISTIC_GLOBALS } = createRequire(import.meta.url)("../../guardrails.cjs") as {
  NONDETERMINISTIC_GLOBALS: string[];
};

const PURE_LAYERS = ["src/shared", "src/sim", "src/ai", "src/data"];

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

const BARREL_SNIPPET = `
import "../render";
import "../ui";
import "../game";
import "../worker";
`;

const BARREL_EXPECTED = [
  ["no-restricted-imports", "'../render'"],
  ["no-restricted-imports", "'../ui'"],
  ["no-restricted-imports", "'../game'"],
  ["no-restricted-imports", "'../worker'"],
] as const;

const NONDETERMINISM_SNIPPET = `
export const violations = [
  navigator,
  fetch("/x"),
  crypto.getRandomValues(new Uint8Array(1)),
  crypto.randomUUID(),
  setTimeout(() => 0, 1),
  setInterval(() => 0, 1),
  requestAnimationFrame(() => 0),
  globalThis.Math.random(),
  globalThis.Date.now(),
  self.fetch("/x"),
  self.setTimeout(() => 0, 1),
  self.crypto.randomUUID(),
  new Date(),
  Date(),
  Date(0),
];
`;

const NONDETERMINISM_EXPECTED = [
  ["no-restricted-globals", "'navigator'"],
  ["no-restricted-globals", "'fetch'"],
  ["no-restricted-globals", "'crypto'"],
  ["no-restricted-globals", "'crypto'"],
  ["no-restricted-globals", "'setTimeout'"],
  ["no-restricted-globals", "'setInterval'"],
  ["no-restricted-globals", "'requestAnimationFrame'"],
  ["no-restricted-globals", "'globalThis'"],
  ["no-restricted-globals", "'globalThis'"],
  ["no-restricted-globals", "'self'"],
  ["no-restricted-globals", "'self'"],
  ["no-restricted-globals", "'self'"],
  ["no-restricted-syntax", "No wall-clock time in the sim."],
  ["no-restricted-syntax", "No wall-clock time in the sim."],
  ["no-restricted-syntax", "No wall-clock time in the sim."],
] as const;

const SIM_IMPORT = ["no-restricted-imports", "'../sim/x'"] as const;
const WORKER_VIOLATIONS = `
import "@babylonjs/core";
import "../render/x";
import "../ui/x";
import "../render";
import "../ui";
export const violations = [Math.random(), Date.now(), document, window, localStorage];
`;
const WORKER_ALLOWED = ["'../game/x'", "'../worker/x'", "performance.now"];
const WORKER_EXPECTED = [
  ...EXPECTED.filter(([, fragment]) => !WORKER_ALLOWED.includes(fragment)),
  ["no-restricted-imports", "'../render'"],
  ["no-restricted-imports", "'../ui'"],
] as const;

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

describe.each(PURE_LAYERS)("nondeterminism rules in %s", (layer) => {
  it("reports ambient time, network, timers, crypto and globalThis access as errors", async () => {
    const { severe, found } = await reportedAs(NONDETERMINISM_SNIPPET, filePathIn(layer));
    expect(severe).toBe(true);
    expectReported(found, NONDETERMINISM_EXPECTED);
  });

  it("reports barrel imports of render, ui, game and worker as errors", async () => {
    const { severe, found } = await reportedAs(BARREL_SNIPPET, filePathIn(layer));
    expect(severe).toBe(true);
    expectReported(found, BARREL_EXPECTED);
  });

  it("ignores a local function named fetch and a Date built from an argument", async () => {
    const snippet = `function fetch(n: number): number {\n  return n;\n}\nexport const T = [fetch(1), new Date(0)];\n`;
    expect(await lintPurity(snippet, filePathIn(layer))).toEqual([]);
  });
});

describe.each(PURE_LAYERS)("every banned global in %s", (layer) => {
  it.each(NONDETERMINISTIC_GLOBALS)("reports a reference to %s", async (name) => {
    const { severe, found } = await reportedAs(`export const v = ${name};\n`, filePathIn(layer));
    expect(severe).toBe(true);
    expectReported(found, [["no-restricted-globals", `'${name}'`]]);
  });
});

describe("src/data is pure", () => {
  it("reports a nested barrel import and a type-only import as errors", async () => {
    const snippet = 'import "../../game";\nimport type { X } from "../game/x";\n';
    const { severe, found } = await reportedAs(snippet, "src/data/levels/probe.ts");
    expect(severe).toBe(true);
    expectReported(found, [
      ["no-restricted-imports", "'../../game'"],
      ["no-restricted-imports", "'../game/x'"],
    ]);
  });

  it("reports imports of the sim and the ai as errors", async () => {
    const snippet = 'import "../sim/x";\nimport "../ai/x";\nimport "../sim";\nimport "../ai";\n';
    const { severe, found } = await reportedAs(snippet, filePathIn("src/data"));
    expect(severe).toBe(true);
    expectReported(found, [
      ["no-restricted-imports", "'../sim/x'"],
      ["no-restricted-imports", "'../ai/x'"],
      ["no-restricted-imports", "'../sim'"],
      ["no-restricted-imports", "'../ai'"],
    ]);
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

  it("reports the barrel import of the sim as an error", async () => {
    const { severe, found } = await reportedAs('import "../sim";\n', filePathIn("src/ai"));
    expect(severe).toBe(true);
    expectReported(found, [["no-restricted-imports", "'../sim'"]]);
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
