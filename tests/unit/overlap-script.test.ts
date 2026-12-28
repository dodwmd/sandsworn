import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

interface FakePr {
  number: number;
  files: string[];
  changedFiles?: number;
}

interface RunResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), "../../scripts/overlap.sh");
const FAKE_GH = `#!/usr/bin/env bash
set -euo pipefail
printf '%s\\n' "$*" > "$FAKE_GH_ARGS"
if [[ -n "\${FAKE_GH_FAIL:-}" ]]; then echo "gh: not logged in" >&2; exit 4; fi
while [[ $# -gt 0 && "$1" != "--jq" ]]; do shift; done
jq -r "$2" "$FAKE_GH_JSON"
`;

const dir = mkdtempSync(join(tmpdir(), "overlap-"));
writeFileSync(join(dir, "gh"), FAKE_GH);
chmodSync(join(dir, "gh"), 0o755);
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

const runOverlap = (prs: FakePr[], fail = false): RunResult => {
  const json = prs.map((pr) => ({
    number: pr.number,
    files: pr.files.map((path) => ({ path })),
    changedFiles: pr.changedFiles ?? pr.files.length,
  }));
  writeFileSync(join(dir, "prs.json"), JSON.stringify(json));
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${dir}:${process.env.PATH ?? ""}`,
    FAKE_GH_JSON: join(dir, "prs.json"),
    FAKE_GH_ARGS: join(dir, "args.txt"),
  };
  if (fail) env.FAKE_GH_FAIL = "1";
  const result = spawnSync(SCRIPT, [], { env, encoding: "utf8" });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
};

describe("scripts/overlap.sh", () => {
  it("lists each shared file once with its PRs in numeric order", () => {
    const result = runOverlap([
      { number: 100, files: ["src/a.ts", "src/b.ts"] },
      { number: 9, files: ["src/a.ts", "src/c.ts"] },
      { number: 20, files: ["src/a.ts", "src/b.ts"] },
    ]);
    expect(result.stdout).toBe("src/a.ts:#9 #20 #100\nsrc/b.ts:#20 #100\n");
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
  });

  it("says so when no file is shared", () => {
    const result = runOverlap([
      { number: 1, files: ["src/a.ts"] },
      { number: 2, files: ["src/b.ts"] },
    ]);
    expect(result.stdout).toBe("no overlapping files\n");
    expect(result.status).toBe(0);
  });

  it("asks gh for open PRs with their changed-file counts", () => {
    const result = runOverlap([]);
    const args = readFileSync(join(dir, "args.txt"), "utf8");
    expect(args).toContain("pr list --state open --limit 200 --json number,files,changedFiles");
    expect(result.stdout).toBe("no overlapping files\n");
    expect(result.status).toBe(0);
  });

  it("fails with gh's error when gh fails", () => {
    const result = runOverlap([{ number: 1, files: ["src/a.ts"] }], true);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("gh: not logged in");
    expect(result.stdout).toBe("");
  });

  it("warns and fails when gh truncated a PR's file list", () => {
    const result = runOverlap([
      { number: 7, files: ["src/a.ts"], changedFiles: 161 },
      { number: 8, files: ["src/a.ts"] },
    ]);
    expect(result.stderr).toContain("#7 lists 1 of 161 changed files");
    expect(result.stdout).toBe("src/a.ts:#7 #8\n");
    expect(result.status).toBe(1);
  });

  it("warns and fails when the PR list reaches the limit", () => {
    const prs = Array.from({ length: 200 }, (_, i) => ({
      number: i + 1,
      files: [`f${String(i)}`],
    }));
    const result = runOverlap(prs);
    expect(result.stderr).toContain("200 open PRs returned, the --limit");
    expect(result.status).toBe(1);
  });
});
