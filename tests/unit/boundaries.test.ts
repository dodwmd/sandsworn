import { describe, expect, it } from "vitest";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

function tsFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return tsFiles(path);
    return path.endsWith(".ts") ? [path] : [];
  });
}

describe("purity lint globs target existing source dirs", () => {
  it.each(["src/sim", "src/shared"])("%s contains source files", (dir) => {
    expect(tsFiles(dir).length).toBeGreaterThan(0);
  });
});
