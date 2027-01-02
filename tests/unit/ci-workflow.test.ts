import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const workflow = readFileSync(
  resolve(dirname(fileURLToPath(import.meta.url)), "../../.github/workflows/ci.yml"),
  "utf8",
);
const testJob = workflow.slice(workflow.indexOf("\n  test:\n"), workflow.indexOf("\n  build:\n"));

describe("ci.yml test job", () => {
  it("checks the blobs between the download and the merge", () => {
    const download = testJob.indexOf("actions/download-artifact");
    const check = testJob.indexOf("scripts/require-coverage-blobs.sh .vitest/blob");
    const merge = testJob.indexOf("--merge-reports");
    expect(download).toBeGreaterThan(-1);
    expect(check).toBeGreaterThan(download);
    expect(merge).toBeGreaterThan(check);
  });

  it("keeps the gate step and always() that the branch protection relies on", () => {
    expect(testJob).toContain("if: always()");
    expect(testJob).toContain('test "${{ needs.test-shard.result }}" = success');
  });
});
