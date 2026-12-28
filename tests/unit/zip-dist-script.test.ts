import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { dosDateOf, readZipEntries } from "./zipListing";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const SCRIPT = join(ROOT, "scripts/zip-dist.sh");
const VERSION = (
  JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { version: string }
).version;

const dir = mkdtempSync(join(tmpdir(), "zip-dist-"));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function makeDist(name: string): string {
  const dist = join(dir, name);
  mkdirSync(join(dist, "assets"), { recursive: true });
  writeFileSync(join(dist, "index.html"), "<html></html>");
  writeFileSync(join(dist, "assets", "b.js"), "b");
  writeFileSync(join(dist, "assets", "a.js"), "a");
  return dist;
}

function zipDist(dist: string, out: string, tag?: string): ReturnType<typeof spawnSync> {
  const env: NodeJS.ProcessEnv = { ...process.env, DIST_DIR: dist, OUT_DIR: out };
  if (tag !== undefined) env.RELEASE_TAG = tag;
  return spawnSync(SCRIPT, [], { env, encoding: "utf8" });
}

describe("scripts/zip-dist.sh", () => {
  it("zips dist under a versioned folder in sorted order", () => {
    const out = join(dir, "out-listing");
    const result = zipDist(makeDist("dist-listing"), out);
    expect(result.status).toBe(0);
    expect(readZipEntries(join(out, `sandsworn-${VERSION}.zip`)).map((e) => e.name)).toEqual([
      `sandsworn-${VERSION}/assets/a.js`,
      `sandsworn-${VERSION}/assets/b.js`,
      `sandsworn-${VERSION}/index.html`,
    ]);
  });

  it("produces byte-identical archives from the same input", () => {
    const dist = makeDist("dist-repeat");
    zipDist(dist, join(dir, "out-one"));
    zipDist(dist, join(dir, "out-two"));
    const name = `sandsworn-${VERSION}.zip`;
    expect(
      readFileSync(join(dir, "out-one", name)).equals(readFileSync(join(dir, "out-two", name))),
    ).toBe(true);
  });

  it("stamps every entry with the fixed date", () => {
    const out = join(dir, "out-dates");
    zipDist(makeDist("dist-dates"), out);
    const entries = readZipEntries(join(out, `sandsworn-${VERSION}.zip`));
    expect(entries).toHaveLength(3);
    for (const entry of entries) {
      expect(entry.dosDate).toBe(dosDateOf(2000, 1, 1));
      expect(entry.dosTime).toBe(0);
    }
  });

  it("accepts a tag that matches package.json", () => {
    expect(zipDist(makeDist("dist-tag"), join(dir, "out-tag"), `v${VERSION}`).status).toBe(0);
  });

  it("rejects a tag that differs from package.json", () => {
    const result = zipDist(makeDist("dist-badtag"), join(dir, "out-badtag"), "v99.0.0");
    expect(result.status).not.toBe(0);
    expect(String(result.stderr)).toContain("does not match package.json version");
  });

  it("fails when dist has not been built", () => {
    const result = zipDist(join(dir, "missing"), join(dir, "out-missing"));
    expect(result.status).not.toBe(0);
    expect(String(result.stderr)).toContain("make build");
  });
});
