import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), "../../scripts/remove-profiles.sh");
const dir = mkdtempSync(join(tmpdir(), "profiles-"));
const tmp = join(dir, "tmp");
const other = join(dir, "other");
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

const profile = (path: string): string => {
  mkdirSync(path, { recursive: true });
  writeFileSync(join(path, "canary"), "");
  return path;
};

describe("scripts/remove-profiles.sh", () => {
  it("removes a profile directly in TMPDIR and keeps every path that only looks like one", () => {
    const removed = profile(join(tmp, "ssw-AbC123"));
    profile(join(other, "ssw-DoTdOt"));
    profile(join(other, "ssw-SyMlNk"));
    profile(join(other, "ssw-LnKlnk"));
    profile(join(other, "ssw-Other1"));
    profile(join(tmp, "ssw-Inside"));
    mkdirSync(join(tmp, "sub"));
    symlinkSync(other, join(tmp, "link"));
    symlinkSync(join(other, "ssw-LnKlnk"), join(tmp, "ssw-LnKlnk"));
    const kept = [
      `${tmp}/../other/ssw-DoTdOt`,
      join(tmp, "link/ssw-SyMlNk"),
      join(tmp, "ssw-LnKlnk"),
      join(other, "ssw-Other1"),
      `${tmp}/sub/../ssw-Inside`,
    ];
    const result = spawnSync(SCRIPT, [removed, ...kept], {
      env: { ...process.env, TMPDIR: tmp },
      encoding: "utf8",
    });
    expect(result.status).toBe(0);
    expect(existsSync(removed)).toBe(false);
    for (const path of [...kept, join(other, "ssw-LnKlnk/canary"), join(tmp, "ssw-Inside")]) {
      expect(existsSync(path), path).toBe(true);
    }
    expect(result.stderr.split("\n").filter(Boolean)).toHaveLength(kept.length);
  });
});
