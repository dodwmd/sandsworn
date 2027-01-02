import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSandbox, installStub, type Sandbox } from "./support/scriptSandbox";

let sandbox: Sandbox;
beforeEach(() => {
  sandbox = createSandbox("sandbox-test-");
});
afterEach(() => {
  vi.unstubAllEnvs();
  sandbox.dispose();
});

const call = (args: string[], extra: Record<string, string> = {}): SpawnSyncReturns<string> =>
  spawnSync(join(sandbox.bin, "stubbed"), args, { env: sandbox.env(extra), encoding: "utf8" });

describe("script sandbox", () => {
  it("records each call's arguments exactly, including spaces", () => {
    const stub = installStub(sandbox, "stubbed");
    call(["a b", "c"]);
    call(["d"]);
    expect(stub.calls()).toEqual([["a b", "c"], ["d"]]);
  });

  it("tells no arguments, one empty argument and a newline inside an argument apart", () => {
    const stub = installStub(sandbox, "stubbed");
    call([]);
    call([""]);
    call(["a\nb"]);
    call(["a", "b"]);
    expect(stub.calls()).toEqual([[], [""], ["a\nb"], ["a", "b"]]);
  });

  it("exits 0 until told otherwise, then with the chosen status", () => {
    const stub = installStub(sandbox, "stubbed");
    expect(call(["x"]).status).toBe(0);
    stub.exitWith(9);
    expect(call(["x"]).status).toBe(9);
  });

  it("records the environment the stub was run with", () => {
    const stub = installStub(sandbox, "stubbed");
    call([], { MARKER: "seen" });
    expect(stub.lastEnvironment().MARKER).toBe("seen");
  });

  it("builds an environment from an allow-list, not from the caller's", () => {
    vi.stubEnv("SANDSWORN_SLOT_WAIT_S", "1");
    vi.stubEnv("GIT_DIR", "/nowhere");
    vi.stubEnv("CI", "true");
    const env = sandbox.env();
    expect(Object.keys(env).sort((a, b) => a.localeCompare(b))).toEqual(["HOME", "PATH", "TMPDIR"]);
    expect(env.HOME).toBe(sandbox.home);
    expect(env.TMPDIR).toBe(sandbox.home);
  });

  it("removes its directory on dispose", () => {
    sandbox.dispose();
    expect(existsSync(join(sandbox.dir))).toBe(false);
  });
});
