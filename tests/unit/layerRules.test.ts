import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import {
  cruise,
  type ICruiseResult,
  type IConfiguration,
  type IDependency,
} from "dependency-cruiser";

const config = createRequire(import.meta.url)("../../.dependency-cruiser.cjs") as IConfiguration;
interface ForbiddenRule {
  name: string;
  severity: string;
  from: { path?: string | string[] };
  to: { path?: string | string[] };
}

const MODELLED_RULE_KEYS = ["comment", "from", "name", "severity", "to"];
const NO_CIRCULAR_SHAPE = {
  name: "no-circular",
  severity: "error",
  from: {},
  to: { circular: true },
};

const forbiddenRules = (config.forbidden ?? []) as unknown as ForbiddenRule[];
const SHARED = { "src/shared/codes.ts": "export const A = 1;\n" };
const BABYLON = "@babylonjs/core";
const NON_LAYER_RULES = new Set(["no-orphans"]);

interface RuleCase {
  rule: string;
  fromFile: string;
  toFile: string;
  cyclic?: boolean;
}

const file = (layer: string): string => `src/${layer}/f.ts`;
const target = (layer: string): string => (layer === "babylon" ? BABYLON : file(layer));

function cross(rule: string, froms: string[], tos: string[]): RuleCase[] {
  return froms.flatMap((from) =>
    tos.map((to) => ({ rule, fromFile: file(from), toFile: target(to) })),
  );
}

const RULE_CASES: RuleCase[] = [
  { rule: "no-circular", fromFile: "src/game/a.ts", toFile: "src/game/b.ts", cyclic: true },
  ...cross("sim-is-pure", ["sim", "ai"], ["render", "ui", "game", "worker", "babylon"]),
  ...cross("ai-does-not-import-sim", ["ai"], ["sim"]),
  ...cross("data-is-pure", ["data"], ["render", "ui", "game", "worker", "sim", "ai", "babylon"]),
  ...cross("render-is-below-ui-and-game", ["render"], ["ui", "game"]),
  ...cross("game-does-not-import-ai", ["game"], ["ai"]),
  ...cross("render-ui-dont-mutate-sim", ["render", "ui"], ["sim", "ai", "worker"]),
  ...cross("game-does-not-import-worker", ["game"], ["worker"]),
  ...cross("worker-is-headless", ["worker"], ["render", "ui", "babylon"]),
  ...cross(
    "shared-is-neutral",
    ["shared"],
    ["sim", "ai", "render", "ui", "game", "worker", "data", "babylon"],
  ),
];

function layersOf(pattern: string): string[] {
  if (pattern.includes("@babylonjs")) return ["babylon"];
  const group = /^\^src\/\(?([a-z|]+)\)?/.exec(pattern);
  if (!group?.[1]) throw new Error(`unrecognised path pattern ${pattern}`);
  return group[1].split("|");
}

function layersOfAll(path: string | string[] | undefined): string[] {
  return [path ?? []].flat().flatMap(layersOf);
}

function layerOfFile(name: string): string {
  return name.startsWith("src/") ? (name.split("/")[1] ?? "") : "babylon";
}

function configCombinations(): string[] {
  return forbiddenRules
    .filter((r) => !NON_LAYER_RULES.has(r.name))
    .flatMap((r) =>
      layersOfAll(r.from.path).flatMap((from) =>
        layersOfAll(r.to.path).map((to) => `${r.name}:${from}>${to}`),
      ),
    );
}

function tableCombinations(): string[] {
  return RULE_CASES.filter((c) => !c.cyclic).map(
    (c) => `${c.rule}:${layerOfFile(c.fromFile)}>${layerOfFile(c.toFile)}`,
  );
}

const moduleOf = (path: string): string => `./${basename(path, ".ts")}`;

function sourcesFor({ fromFile, toFile, cyclic }: RuleCase): Record<string, string> {
  if (!toFile.startsWith("src/")) {
    return { [fromFile]: `import "${toFile}";\nexport const F = 1;\n` };
  }
  const relative = `../${toFile.split("/").slice(1).join("/")}`;
  const specifier = dirname(fromFile) === dirname(toFile) ? moduleOf(toFile) : relative;
  const back = cyclic ? `import "${moduleOf(fromFile)}";\n` : "";
  return {
    [fromFile]: `import "${specifier}";\nexport const F = 1;\n`,
    [toFile]: `${back}export const T = 1;\n`,
  };
}

describe("dependency-cruiser layer rules", () => {
  let root = "";

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "layer-rules-"));
    symlinkSync(resolve("node_modules"), join(root, "node_modules"));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  async function cruiseDependencies(
    files: Record<string, string>,
    entry: string,
  ): Promise<IDependency[]> {
    for (const [name, source] of Object.entries(files)) {
      mkdirSync(dirname(join(root, name)), { recursive: true });
      writeFileSync(join(root, name), source);
    }
    const options = { baseDir: root, ruleSet: config, validate: true, tsPreCompilationDeps: true };
    const result = await cruise([entry], options);
    const { modules } = result.output as ICruiseResult;
    return modules.flatMap((m) => m.dependencies);
  }

  async function violations(files: Record<string, string>, entry: string): Promise<string[]> {
    const dependencies = await cruiseDependencies(files, entry);
    return dependencies.flatMap((d) => (d.rules ?? []).map((r) => `${r.name}:${r.severity}`));
  }

  it.each(RULE_CASES)("$rule rejects $fromFile importing $toFile", async (ruleCase) => {
    const found = await violations(sourcesFor(ruleCase), ruleCase.fromFile);
    expect(found).toContain(`${ruleCase.rule}:error`);
  });

  it.each([
    ["dynamic import", 'export const load = async () => import("../render/x");\n'],
    ["require", 'export const load = () => require("../render/x");\n'],
  ])("rejects a %s from sim of a render module", async (_form, source) => {
    const files = { "src/sim/f.ts": source, "src/render/x.ts": "export const X = 1;\n" };
    expect(await violations(files, "src/sim/f.ts")).toContain("sim-is-pure:error");
  });

  it.each(["render", "ui", "sim", "data"])(
    "accepts a %s file importing src/shared",
    async (layer) => {
      const dependencies = await cruiseDependencies(
        {
          ...SHARED,
          [`src/${layer}/f.ts`]: 'import { A } from "../shared/codes";\nexport const F = A;\n',
        },
        `src/${layer}/f.ts`,
      );
      expect(dependencies.map((d) => [d.resolved, d.couldNotResolve])).toEqual([
        ["src/shared/codes.ts", false],
      ]);
      expect(dependencies.flatMap((d) => d.rules ?? [])).toEqual([]);
    },
  );
});

describe("layer rule table guard", () => {
  const layerRules = forbiddenRules.filter((r) => !NON_LAYER_RULES.has(r.name));

  it("lists exactly the config's layer rules, all at error severity", () => {
    const tabled = [...new Set(RULE_CASES.map((c) => c.rule))].sort((a, b) => a.localeCompare(b));
    expect(layerRules.map((r) => r.name).sort((a, b) => a.localeCompare(b))).toEqual(tabled);
    expect(layerRules.filter((r) => r.severity !== "error")).toEqual([]);
  });

  it("exercises every from and to path alternative of every rule", () => {
    expect([...tableCombinations()].sort((a, b) => a.localeCompare(b))).toEqual(
      [...new Set(configCombinations())].sort((a, b) => a.localeCompare(b)),
    );
  });

  it("models every condition: layer rules carry only path conditions", () => {
    const sorted = (o: object): string[] => Object.keys(o).sort((a, b) => a.localeCompare(b));
    const shapes = layerRules
      .filter((r) => r.name !== "no-circular")
      .map((r) => ({
        name: r.name,
        extraRuleKeys: sorted(r).filter((k) => !MODELLED_RULE_KEYS.includes(k)),
        fromKeys: sorted(r.from),
        toKeys: sorted(r.to),
      }));
    expect(shapes.filter((s) => s.extraRuleKeys.length > 0)).toEqual([]);
    expect(
      shapes.filter((s) => s.fromKeys.join() !== "path" || s.toKeys.join() !== "path"),
    ).toEqual([]);
    expect(layerRules.find((r) => r.name === "no-circular")).toEqual(NO_CIRCULAR_SHAPE);
  });

  it("exempts only no-orphans, a warn-level hygiene check rather than a layer rule", () => {
    const exempt = forbiddenRules.filter((r) => NON_LAYER_RULES.has(r.name));
    expect(exempt.map((r) => r.severity)).toEqual(["warn"]);
  });
});
