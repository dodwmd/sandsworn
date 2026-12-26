import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

function tsFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return tsFiles(path);
    return path.endsWith(".ts") ? [path] : [];
  });
}

function optionalTsFiles(dir: string): string[] {
  return existsSync(dir) ? tsFiles(dir) : [];
}

describe("sim, ai and shared purity", () => {
  const forbiddenImport = /from\s+["'](@babylonjs|.*\/(render|ui|game|worker)\/)/;
  const browserGlobals = /\b(document|window|localStorage)\./;
  const nondeterminism = /Math\.random|Date\.now/;

  it("scans a non-empty src/sim", () => {
    expect(existsSync("src/sim")).toBe(true);
    expect(tsFiles("src/sim").length).toBeGreaterThan(0);
  });

  it.each(["src/sim", "src/ai", "src/shared"])(
    "%s has no render, ui, DOM or clock dependencies",
    (dir) => {
      for (const file of optionalTsFiles(dir)) {
        const source = readFileSync(file, "utf8");
        expect(forbiddenImport.test(source), file).toBe(false);
        expect(browserGlobals.test(source), file).toBe(false);
        expect(nondeterminism.test(source), file).toBe(false);
      }
    },
  );
});

describe("src/shared is a neutral layer", () => {
  const otherLayerImport = /from\s+["'][^"']*\b(sim|ai|render|ui|game|worker|data)\//;

  it("has files and imports nothing from other src layers", () => {
    const files = tsFiles("src/shared");
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      expect(otherLayerImport.test(readFileSync(file, "utf8")), file).toBe(false);
    }
  });
});
