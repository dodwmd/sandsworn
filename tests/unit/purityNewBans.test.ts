import { beforeAll, describe, expect, it } from "vitest";
import { lintPurity, warmUpPurityLint } from "./support/purityLint";

beforeAll(warmUpPurityLint);

const PURE_LAYERS = ["src/shared", "src/sim", "src/ai", "src/data"];
const OTHER_PLACES = ["src/render", "src/ui", "src/game", "src/worker", "tests/unit"];
const DATE_MESSAGE = "use the sim tick for time and the seeded Rng for randomness";

const GLOBAL_ROWS = [
  ["queueMicrotask", "No microtask scheduling"],
  ["setImmediate", "No deferred callbacks"],
  ["requestIdleCallback", "No idle scheduling"],
  ["Intl", "format in the ui"],
] as const;

const DATE_VALUE_ROWS = [
  ["alias", "const D = Date;\nexport const v = new D();"],
  ["alias with as", "const D = Date as DateConstructor;\nexport const v = new D();"],
  ["destructured", "const { UTC } = Date;\nexport const v = UTC;"],
  ["assigned", "let E: unknown;\nE = Date;\nexport const v = E;"],
  ["satisfies", "export const v = Date satisfies unknown;"],
  ["array element", "export const v = [Date];"],
  ["spread", "export const v = [...(Date as unknown as number[])];"],
  ["object value", "export const v = { clock: Date };"],
  ["shorthand", "export const v = { Date };"],
  ["argument", "export const v = String(Date);"],
  ["call argument", "export const v = Number(Date);"],
  ["new argument", "declare const X: new (d: unknown) => unknown;\nexport const v = new X(Date);"],
  ["computed member", "declare const o: Record<string, number>;\nexport const v = o[Date];"],
  ["computed named member", "const now = 1;\nexport const v = Date[now];"],
  ["computed key", "export const v = { [Date]: 1 };"],
  ["computed class key", "export class V {\n  [Date] = 1;\n}"],
  ["instanceof left", "declare const X: new () => unknown;\nexport const v = Date instanceof X;"],
  ["void", "export const v = void Date;"],
  ["negation", "export const v = !Date;"],
  ["extends", "export class V extends Date {}"],
  ["call", "export const v = Date.call(null);"],
  ["apply", "export const v = Date.apply(null, []);"],
  ["bind", "export const v = new (Date.bind(null))();"],
  ["computed member call", 'const k = "now" as const;\nexport const v = Date[k]();'],
  [
    "prototype constructor",
    "const D = Date.prototype.constructor as DateConstructor;\nexport const v = new D();",
  ],
  ["prototype", "export const v = Date.prototype;"],
  ["parse", 'export const v = Date.parse("2000-01-01");'],
  ["return", "export const v = function () {\n  return Date;\n};"],
  ["arrow body", "export const v = (): unknown => Date;"],
  ["conditional", "export const v = (c: boolean): unknown => (c ? Date : 0);"],
  ["nullish", "export const v = (c: unknown): unknown => c ?? Date;"],
  ["or", "export const v = (c: unknown): unknown => c || Date;"],
  ["default parameter", "export const v = (d = Date): unknown => d;"],
  ["class field", "export class V {\n  d = Date;\n}"],
  ["template", "export const v = `${Date}`;"],
  ["sequence call", "export const v = (0, Date).now();"],
  ["sequence new", "export const v = new (0, Date)();"],
] as const;

const DATE_ALLOWED_ROWS = [
  ["type annotation", "export const v: Date = new Date(0);"],
  ["array type", "export const v: Date[] = [];"],
  ["generic argument", "export const v = new Map<string, Date>();"],
  ["instanceof", "export const v = (x: unknown): boolean => x instanceof Date;"],
  ["typeof", "export const v = typeof Date;"],
  ["fixed date", "export const v = new Date(1000);"],
  ["Date.UTC", "export const v = Date.UTC(2000, 0, 1);"],
  ["property key", "export const v = { Date: 1 };"],
  ["interface key", "export interface V {\n  Date: number;\n}"],
  ["type query", "export type V = typeof Date;"],
  ["class property key", "export class V {\n  Date = 1;\n}"],
  ["member property", "export const v = (o: { Date: number }): number => o.Date;"],
] as const;

const messagesFor = async (snippet: string, path: string): Promise<(string | null)[][]> =>
  (await lintPurity(`${snippet}\n`, path)).map((m) => [m.ruleId, m.message]);

describe.each(PURE_LAYERS)("new nondeterminism bans in %s", (layer) => {
  const path = `${layer}/probe.ts`;

  it.each(GLOBAL_ROWS)("reports %s with its alternative", async (name, message) => {
    const found = await messagesFor(`export const v = ${name};`, path);
    expect(found).toHaveLength(1);
    expect(found[0]?.[0]).toBe("no-restricted-globals");
    expect(found[0]?.[1]).toContain(`'${name}'`);
    expect(found[0]?.[1]).toContain(message);
  });

  it.each(DATE_VALUE_ROWS)("reports Date as a value: %s", async (_form, snippet) => {
    const found = await messagesFor(snippet, path);
    expect(found).toHaveLength(1);
    expect(found[0]?.[0]).toBe("no-restricted-syntax");
    expect(found[0]?.[1]).toContain(DATE_MESSAGE);
  });

  it.each(DATE_ALLOWED_ROWS)("allows Date as %s", async (_form, snippet) => {
    expect(await messagesFor(snippet, path)).toEqual([]);
  });
});

describe.each(OTHER_PLACES)("the new bans do not reach %s", (place) => {
  const path = `${place}/probe.ts`;

  it.each(GLOBAL_ROWS)("allows %s", async (name) => {
    expect(await messagesFor(`export const v = ${name};`, path)).toEqual([]);
  });

  it("allows Date as an alias", async () => {
    expect(await messagesFor("const D = Date;\nexport const v = D;", path)).toEqual([]);
  });
});
