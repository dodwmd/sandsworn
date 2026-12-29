import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const dir = mkdtempSync(join(tmpdir(), "publish-release-"));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function makeRepo(name: string, notes?: string): string {
  const repo = join(dir, name);
  mkdirSync(join(repo, "scripts"), { recursive: true });
  mkdirSync(join(repo, "release"));
  mkdirSync(join(repo, "bin"));
  cpSync(join(ROOT, "scripts/publish-release.sh"), join(repo, "scripts/publish-release.sh"));
  writeFileSync(join(repo, "release", "sandsworn-9.9.9.zip"), "zip");
  writeFileSync(join(repo, "bin", "gh"), '#!/bin/sh\nprintf "%s\\n" "$@" > "$GH_ARGS_FILE"\n', {
    mode: 0o755,
  });
  if (notes !== undefined) {
    mkdirSync(join(repo, "release-notes"));
    writeFileSync(join(repo, "release-notes", "v9.9.9.md"), notes);
  }
  return repo;
}

function publish(repo: string): string[] {
  const argsFile = join(repo, "gh-args");
  const env = {
    ...process.env,
    PATH: `${join(repo, "bin")}:${process.env.PATH ?? ""}`,
    GITHUB_REF_NAME: "v9.9.9",
    GH_ARGS_FILE: argsFile,
  };
  const result = spawnSync(join(repo, "scripts/publish-release.sh"), [], { env, encoding: "utf8" });
  expect(result.status, result.stderr).toBe(0);
  return readFileSync(argsFile, "utf8").trim().split("\n");
}

describe("scripts/publish-release.sh", () => {
  it("publishes the zip with notes generated from merged pull requests", () => {
    const args = publish(makeRepo("generated"));
    expect(args).toEqual([
      "release",
      "create",
      "v9.9.9",
      "release/sandsworn-9.9.9.zip",
      "--title",
      "v9.9.9",
      "--generate-notes",
      "--verify-tag",
    ]);
  });

  it("puts the tag's hand-written notes above the generated list", () => {
    const args = publish(makeRepo("highlights", "## Highlights\n"));
    expect(args.slice(-2)).toEqual(["--notes-file", "release-notes/v9.9.9.md"]);
    expect(args).toContain("--generate-notes");
  });
});
