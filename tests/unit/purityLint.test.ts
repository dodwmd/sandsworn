import { createRequire } from "node:module";
import { beforeAll, describe, expect, it } from "vitest";
import { lintPurity, warmUpPurityLint } from "./support/purityLint";

beforeAll(warmUpPurityLint);

interface LayerBan {
  from: string[];
  to: string[];
  babylon?: boolean;
}

const { LAYER_BANS, NONDETERMINISTIC_GLOBALS } = createRequire(import.meta.url)(
  "../../guardrails.cjs",
) as { LAYER_BANS: Record<string, LayerBan>; NONDETERMINISTIC_GLOBALS: string[] };

const PURE_LAYERS = ["src/shared", "src/sim", "src/ai", "src/data"];

const filePathIn = (layer: string): string => `${layer}/purityProbe.ts`;

const VIOLATING_SNIPPET = `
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
  ["no-restricted-properties", "Math.random"],
  ["no-restricted-properties", "Date.now"],
  ["no-restricted-properties", "performance.now"],
  ["no-restricted-globals", "'document'"],
  ["no-restricted-globals", "'window'"],
  ["no-restricted-globals", "'localStorage'"],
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

const ALIAS_SNIPPET = `
const D = Date;
const { UTC } = Date;
let E: unknown;
E = Date;
export const violations = [D, UTC, E, [Date], [Date][0], Date];
export const pick = { clock: Date };
export const read = (): unknown => Date;
export const passed = String(Date);
`;

const ALIAS_EXPECTED_COUNT = 9;

const INTL_SNIPPET = `export const v = new Intl.DateTimeFormat().format();\n`;

const ALLOWED_DATE_AND_SEEDED_SNIPPET = `
import { Rng } from "./rng";
import { toFixed } from "./fixed";
export type Stamp = Date;
export const fixedDate = new Date(0);
export const utc = Date.UTC(2000, 0, 1);
export const seeded = new Rng(1).next();
export const n = toFixed(1);
`;

const SCHEDULING_GLOBALS = ["queueMicrotask", "setImmediate", "requestIdleCallback", "Intl"];

const WORKER_VIOLATIONS = `
export const violations = [Math.random(), Date.now(), document, window, localStorage];
`;
const WORKER_EXPECTED = EXPECTED.filter(([, fragment]) => fragment !== "performance.now");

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

describe.each(PURE_LAYERS)("scheduling and locale globals in %s", (layer) => {
  it.each(SCHEDULING_GLOBALS)("reports a reference to %s", async (name) => {
    const { severe, found } = await reportedAs(`export const v = ${name};\n`, filePathIn(layer));
    expect(severe).toBe(true);
    expectReported(found, [["no-restricted-globals", `'${name}'`]]);
  });
});

describe.each(PURE_LAYERS)("date aliasing and Intl in %s", (layer) => {
  it("reports Date used as a value, so an alias cannot build a wall-clock date", async () => {
    const { severe, found } = await reportedAs(ALIAS_SNIPPET, filePathIn(layer));
    expect(severe).toBe(true);
    expect(found).toHaveLength(ALIAS_EXPECTED_COUNT);
    expect(found.every(([id]) => id === "no-restricted-syntax")).toBe(true);
  });

  it("reports Intl, which depends on locale and clock", async () => {
    const { severe, found } = await reportedAs(INTL_SNIPPET, filePathIn(layer));
    expect(severe).toBe(true);
    expectReported(found, [["no-restricted-globals", "'Intl'"]]);
  });

  it("allows Date as a type, a fixed Date, Date.UTC and the seeded helpers", async () => {
    const messages = await lintPurity(ALLOWED_DATE_AND_SEEDED_SNIPPET, filePathIn(layer));
    expect(messages).toEqual([]);
  });
});

describe.each(["src/render", "src/ui", "src/game"])("bans do not reach %s", (layer) => {
  it("allows the ambient forms banned in the deterministic layers", async () => {
    const snippet = `const D = Date;\nexport const v = [D, Intl, queueMicrotask, setImmediate, requestIdleCallback];\n`;
    expect(await lintPurity(snippet, filePathIn(layer))).toEqual([]);
  });
});

describe("purity rules in src/worker", () => {
  it("reports DOM, randomness and wall-clock use as errors", async () => {
    const { severe, found } = await reportedAs(WORKER_VIOLATIONS, filePathIn("src/worker"));
    expect(severe).toBe(true);
    expectReported(found, WORKER_EXPECTED);
  });

  it("allows the injected performance clock", async () => {
    const snippet = `export const t = performance.now();\n`;
    expect(await lintPurity(snippet, filePathIn("src/worker"))).toEqual([]);
  });
});

interface Pair {
  rule: string;
  from: string;
  to: string;
}

const unique = (items: string[]): string[] => [...new Set(items)];
const bans = Object.values(LAYER_BANS);
const PAIRS: Pair[] = Object.entries(LAYER_BANS).flatMap(([rule, ban]) =>
  ban.from.flatMap((from) => ban.to.map((to) => ({ rule, from, to }))),
);
const FROM_LAYERS = unique(bans.flatMap((ban) => ban.from));
const ALL_LAYERS = unique(bans.flatMap((ban) => [...ban.from, ...ban.to]));
const bansFrom = (from: string): LayerBan[] => bans.filter((ban) => ban.from.includes(from));
const bannedTargets = (from: string): string[] => unique(bansFrom(from).flatMap((ban) => ban.to));
const allowedTargets = (from: string): string[] =>
  ALL_LAYERS.filter((layer) => !bannedTargets(from).includes(layer));
const bansBabylon = (from: string): boolean => bansFrom(from).some((ban) => ban.babylon);
const probeIn = (layer: string, nested = false): string =>
  `src/${layer}/${nested ? "levels/" : ""}probe.ts`;

describe("the LAYER_BANS-derived import rows", () => {
  it("cover the eight layers that carry a ban", () => {
    expect(FROM_LAYERS).toHaveLength(8);
    expect(FROM_LAYERS).toEqual(
      expect.arrayContaining(["ai", "data", "game", "render", "shared", "sim", "ui", "worker"]),
    );
  });
});

describe.each(PAIRS)("$rule: src/$from may not import src/$to", ({ from, to }) => {
  it("reports deep, barrel and type-only imports as errors", async () => {
    const snippet = `import "../${to}/x";\nimport "../${to}";\nimport type { T } from "../${to}/y";\n`;
    const { severe, found } = await reportedAs(snippet, probeIn(from));
    expect(severe).toBe(true);
    expectReported(found, [
      ["no-restricted-imports", `'../${to}/x'`],
      ["no-restricted-imports", `'../${to}'`],
      ["no-restricted-imports", `'../${to}/y'`],
    ]);
  });

  it("reports a barrel import from a nested directory as an error", async () => {
    const { severe, found } = await reportedAs(`import "../../${to}";\n`, probeIn(from, true));
    expect(severe).toBe(true);
    expectReported(found, [["no-restricted-imports", `'../../${to}'`]]);
  });
});

describe.each(FROM_LAYERS)("imports from src/%s", (from) => {
  it.each(allowedTargets(from))("allows importing src/%s", async (to) => {
    const snippet = `import "../${to}/x";\nimport "../${to}";\n`;
    expect(await lintPurity(snippet, probeIn(from))).toEqual([]);
  });

  it("treats the Babylon package as the table says", async () => {
    const { severe, found } = await reportedAs('import "@babylonjs/core";\n', probeIn(from));
    if (bansBabylon(from)) {
      expect(severe).toBe(true);
      expectReported(found, [["no-restricted-imports", "'@babylonjs/core'"]]);
    } else {
      expect(found).toEqual([]);
    }
  });
});
