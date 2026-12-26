import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { cruise, type ICruiseResult, type IConfiguration } from "dependency-cruiser";

const config = createRequire(import.meta.url)("../../.dependency-cruiser.cjs") as IConfiguration;
const SHARED = { "src/shared/codes.ts": "export const A = 1;\n" };

describe("dependency-cruiser layer rules", () => {
  let root = "";

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "layer-rules-"));
    symlinkSync(resolve("node_modules"), join(root, "node_modules"));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  async function violations(files: Record<string, string>, entry: string): Promise<string[]> {
    for (const [name, source] of Object.entries(files)) {
      mkdirSync(dirname(join(root, name)), { recursive: true });
      writeFileSync(join(root, name), source);
    }
    const options = { baseDir: root, ruleSet: config, validate: true, tsPreCompilationDeps: true };
    const result = await cruise([entry], options);
    const { modules } = result.output as ICruiseResult;
    return modules.flatMap((m) =>
      m.dependencies.flatMap((d) => (d.rules ?? []).map((r) => `${r.name}:${r.severity}`)),
    );
  }

  it("rejects a render file importing sim", async () => {
    const found = await violations(
      {
        "src/sim/s.ts": "export const S = 1;\n",
        "src/render/r.ts": 'import { S } from "../sim/s";\nexport const R = S;\n',
      },
      "src/render/r.ts",
    );
    expect(found).toContain("render-ui-dont-mutate-sim:error");
  });

  it.each(["render", "ui", "sim"])("accepts a %s file importing src/shared", async (layer) => {
    const found = await violations(
      {
        ...SHARED,
        [`src/${layer}/f.ts`]: 'import { A } from "../shared/codes";\nexport const F = A;\n',
      },
      `src/${layer}/f.ts`,
    );
    expect(found).toEqual([]);
  });

  it.each(["sim", "render", "ui", "game", "data", "ai", "worker"])(
    "rejects src/shared importing %s",
    async (layer) => {
      const found = await violations(
        {
          [`src/${layer}/x.ts`]: "export const X = 1;\n",
          "src/shared/bad.ts": `import { X } from "../${layer}/x";\nexport const B = X;\n`,
        },
        "src/shared/bad.ts",
      );
      expect(found).toContain("shared-is-neutral:error");
    },
  );

  it.each(["shared", "sim", "ai"])("rejects src/%s importing Babylon", async (layer) => {
    const entry = `src/${layer}/engine.ts`;
    const found = await violations(
      { [entry]: 'import { Vector3 } from "@babylonjs/core";\nexport const V = Vector3;\n' },
      entry,
    );
    expect(found).toContain(layer === "shared" ? "shared-is-neutral:error" : "sim-is-pure:error");
  });
});
