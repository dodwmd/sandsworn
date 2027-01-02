import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const SCRIPT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../scripts/require-coverage-blobs.sh",
);
const root = mkdtempSync(join(tmpdir(), "blobs-"));
let scenarios = 0;
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

function run(dir: string): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(SCRIPT, [dir], { encoding: "utf8" });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function check(names: string[]): { status: number | null; stdout: string; stderr: string } {
  const dir = join(root, `case-${String(scenarios++)}`);
  mkdirSync(dir);
  for (const name of names) writeFileSync(join(dir, name), "{}");
  return run(dir);
}

describe("scripts/require-coverage-blobs.sh", () => {
  it("fails when no blob arrived", () => {
    const result = check([]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("no coverage blobs");
  });

  it.each([
    [["blob-2-3.json"], "1 of 3 arrived, missing shard 1 3"],
    [["blob-1-3.json", "blob-3-3.json"], "2 of 3 arrived, missing shard 2"],
  ])("fails and names the missing shards for %j", (names, message) => {
    const result = check(names);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(message);
  });

  it("passes when every shard arrived", () => {
    const result = check(["blob-3-3.json", "blob-1-3.json", "blob-2-3.json"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("all 3 arrived");
  });

  it("passes for a single-shard run", () => {
    expect(check(["blob-1-1.json"]).status).toBe(0);
  });

  it("fails on a blob beyond the shard count", () => {
    const result = check(["blob-1-3.json", "blob-2-3.json", "blob-3-3.json", "blob-4-3.json"]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("outside 1..3");
  });

  it("fails when blobs come from runs with different shard counts", () => {
    const result = check(["blob-1-3.json", "blob-2-2.json"]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("disagree");
  });

  it("fails on a blob file with an unrecognised name", () => {
    const result = check(["blob-1-3.json", "blob-2-3.json", "blob-3-3.json", "blob-extra.json"]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("unexpected blob name");
  });

  it("fails when the directory is missing", () => {
    expect(run(join(root, "absent")).status).toBe(1);
  });
});
