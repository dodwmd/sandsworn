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

describe("sim and ai import boundaries", () => {
  const forbiddenImport = /from\s+["'](@babylonjs|.*\/(render|ui|game|worker)\/)/;
  const browserGlobals = /\b(document|window|localStorage)\./;
  const nondeterminism = /Math\.random|Date\.now/;

  it("scans a non-empty src/sim", () => {
    expect(existsSync("src/sim")).toBe(true);
    expect(tsFiles("src/sim").length).toBeGreaterThan(0);
  });

  it.each(["src/sim", "src/ai"])("%s has no render, ui, DOM or clock dependencies", (dir) => {
    for (const file of optionalTsFiles(dir)) {
      const source = readFileSync(file, "utf8");
      expect(forbiddenImport.test(source), file).toBe(false);
      expect(browserGlobals.test(source), file).toBe(false);
      expect(nondeterminism.test(source), file).toBe(false);
    }
  });
});
