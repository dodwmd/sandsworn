import { describe, expect, it } from "vitest";
import {
  MAX_COMMANDS_PER_MESSAGE,
  MAX_FACTIONS,
  parseClientMessage,
} from "../../src/worker/messages";
import { throwNonError } from "./support/throwNonError";
import { withInherited } from "./support/withInherited";

const init = { type: "init", level: "level-01", factions: ["a", "b"], seed: 3 };

describe("parseClientMessage", () => {
  it("accepts a well-formed init", () => {
    expect(parseClientMessage(init)).toEqual({ ok: true, message: init });
  });

  it("accepts commands and copies the array", () => {
    const cmds = [{ type: "stop", unitIds: [1] }];
    const result = parseClientMessage({ type: "commands", cmds });
    expect(result).toEqual({ ok: true, message: { type: "commands", cmds } });
    if (result.ok && result.message.type === "commands") expect(result.message.cmds).not.toBe(cmds);
  });

  it.each([
    ["null", null],
    ["a string", "init"],
    ["an array", []],
    ["no type", {}],
    ["unknown type", { type: "explode" }],
    ["inherited type", withInherited({}, { type: "init" })],
    ["init without level", { ...init, level: undefined }],
    ["init with empty level", { ...init, level: "" }],
    ["init with long level", { ...init, level: "x".repeat(65) }],
    ["init with non-array factions", { ...init, factions: "a" }],
    ["init with no factions", { ...init, factions: [] }],
    [
      "init with too many factions",
      { ...init, factions: Array.from({ length: MAX_FACTIONS + 1 }, () => "a") },
    ],
    ["init with non-string faction", { ...init, factions: ["a", 2] }],
    ["init with empty faction", { ...init, factions: ["a", ""] }],
    ["init with fractional seed", { ...init, seed: 1.5 }],
    ["init with NaN seed", { ...init, seed: Number.NaN }],
    ["commands without cmds", { type: "commands" }],
    ["commands with non-array", { type: "commands", cmds: {} }],
    ["commands with non-object entry", { type: "commands", cmds: [1] }],
    ["commands with null entry", { type: "commands", cmds: [null] }],
    ["commands with typeless entry", { type: "commands", cmds: [{}] }],
    ["commands with huge length", { type: "commands", cmds: { length: 2 ** 31 } }],
    [
      "commands over the bound",
      {
        type: "commands",
        cmds: Array.from({ length: MAX_COMMANDS_PER_MESSAGE + 1 }, () => ({ type: "stop" })),
      },
    ],
  ])("rejects %s", (_name, data) => {
    const result = parseClientMessage(data);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.length).toBeGreaterThan(0);
  });

  it("ignores fields inherited from the prototype", () => {
    const inherited = withInherited({}, init);
    expect(parseClientMessage(inherited).ok).toBe(false);
  });

  it.each(Object.keys(init))("rejects an init whose %s is only inherited", (field) => {
    const { [field]: inheritedValue, ...own } = init as Record<string, unknown>;
    const message = withInherited(own, { [field]: inheritedValue });
    expect(parseClientMessage(message).ok).toBe(false);
  });

  it("rejects commands whose cmds or entry type is only inherited", () => {
    const cmds = withInherited({ type: "commands" }, { cmds: [{ type: "stop" }] });
    expect(parseClientMessage(cmds).ok).toBe(false);
    const entry = withInherited({}, { type: "stop" });
    expect(parseClientMessage({ type: "commands", cmds: [entry] }).ok).toBe(false);
  });

  it("rejects a control whose type is only inherited", () => {
    const message = withInherited({ action: "pause" }, { type: "control" });
    expect(parseClientMessage(message).ok).toBe(false);
  });

  it("limits factions to eight", () => {
    expect(MAX_FACTIONS).toBe(8);
    expect(MAX_COMMANDS_PER_MESSAGE).toBe(256);
  });

  it("accepts exactly the bound", () => {
    const cmds = Array.from({ length: MAX_COMMANDS_PER_MESSAGE }, () => ({ type: "stop" }));
    expect(parseClientMessage({ type: "commands", cmds }).ok).toBe(true);
  });

  it("accepts the maximum faction count", () => {
    const factions = Array.from({ length: MAX_FACTIONS }, () => "a");
    expect(parseClientMessage({ ...init, factions }).ok).toBe(true);
  });

  it("accepts ids of exactly 64 characters and rejects 65", () => {
    expect(parseClientMessage({ ...init, level: "l".repeat(64) }).ok).toBe(true);
    expect(parseClientMessage({ ...init, level: "l".repeat(65) }).ok).toBe(false);
    expect(parseClientMessage({ ...init, factions: ["f".repeat(64)] }).ok).toBe(true);
    expect(parseClientMessage({ ...init, factions: ["f".repeat(65)] }).ok).toBe(false);
  });

  it("rejects the whole init when one faction is invalid", () => {
    expect(parseClientMessage({ ...init, factions: ["a", ""] }).ok).toBe(false);
    expect(parseClientMessage({ ...init, factions: ["a", 3] }).ok).toBe(false);
  });

  it("rejects commands when only some entries are valid", () => {
    const cmds = [{ type: "stop" }, 5];
    expect(parseClientMessage({ type: "commands", cmds }).ok).toBe(false);
    expect(parseClientMessage({ type: "commands", cmds: [5, { type: "stop" }] }).ok).toBe(false);
  });

  it("does not throw on a throwing getter", () => {
    const hostile = {
      get type(): string {
        throw new Error("boom");
      },
    };
    expect(parseClientMessage(hostile)).toEqual({ ok: false, error: "boom" });
  });

  it("reports a non-Error throw as unreadable", () => {
    const hostile = {
      get type(): string {
        return throwNonError();
      },
    };
    expect(parseClientMessage(hostile)).toEqual({ ok: false, error: "unreadable message" });
  });
});
