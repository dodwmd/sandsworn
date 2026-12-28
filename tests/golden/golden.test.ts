import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { atTicks, expectGolden } from "./golden";

const SCRIPT = resolve(import.meta.dirname, "../../scripts/golden-update.sh");
const PINNED = { "0": "aaaaaaaa", "9": "bbbbbbbb" };

let dir = "";

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "golden-"));
  process.env.GOLDEN_FILE = join(dir, "hashes.json");
  writeFileSync(join(dir, "hashes.json"), JSON.stringify({ zeta: { "1": "11111111" } }));
});

afterEach(() => {
  delete process.env.GOLDEN_FILE;
  delete process.env.GOLDEN_UPDATE;
  rmSync(dir, { recursive: true, force: true });
});

function pin(): void {
  writeFileSync(join(dir, "hashes.json"), JSON.stringify({ scenario: PINNED }));
}

describe("expectGolden", () => {
  it("passes when every tick matches", () => {
    pin();
    expect(() => {
      expectGolden("scenario", atTicks([0, 9], ["aaaaaaaa", "bbbbbbbb"]));
    }).not.toThrow();
  });

  it("names the scenario, the tick and the re-pin command on a mismatch", () => {
    pin();
    expect(() => {
      expectGolden("scenario", atTicks([0, 9], ["aaaaaaaa", "cccccccc"]));
    }).toThrow(/golden "scenario".*make golden-update/);
    expect(() => {
      expectGolden("scenario", atTicks([0, 9], ["aaaaaaaa", "cccccccc"]));
    }).toThrow(/'9': 'cccccccc'.*'9': 'bbbbbbbb'/);
  });

  it("fails a scenario missing from the file instead of writing it", () => {
    expect(() => {
      expectGolden("scenario", atTicks([0], ["aaaaaaaa"]));
    }).toThrow(/"scenario" is missing/);
    expect(readFileSync(join(dir, "hashes.json"), "utf8")).not.toContain("scenario");
  });

  it("records the scenario sorted by id when updating", () => {
    process.env.GOLDEN_UPDATE = "1";
    expectGolden("alpha", atTicks([0], ["aaaaaaaa"]));
    const written = readFileSync(join(dir, "hashes.json"), "utf8");
    const parsed = JSON.parse(written) as Record<string, unknown>;
    expect(Object.keys(parsed)).toEqual(["alpha", "zeta"]);
    expect(parsed.alpha).toEqual({ "0": "aaaaaaaa" });
    expect(written.endsWith("}\n")).toBe(true);
  });
});

describe("golden-update.sh", () => {
  it("refuses to run on a dirty tree", () => {
    mkdirSync(join(dir, "scripts"));
    mkdirSync(join(dir, "bin"));
    copyFileSync(SCRIPT, join(dir, "scripts", "golden-update.sh"));
    writeFileSync(join(dir, "bin", "git"), "#!/bin/sh\necho ' M tests/golden/hashes.json'\n");
    chmodSync(join(dir, "bin", "git"), 0o755);
    const result = spawnSync("/bin/bash", [join(dir, "scripts", "golden-update.sh")], {
      encoding: "utf8",
      env: { ...process.env, PATH: `${join(dir, "bin")}:${process.env.PATH ?? ""}` },
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("working tree is dirty");
  });
});
