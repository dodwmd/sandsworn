import { describe, expect, it } from "vitest";
import { parseClientMessage } from "../../src/worker/messages";
import { withInherited } from "./support/withInherited";

const invalidAction = {
  ok: false,
  error: "control.action must be pause, resume or speed",
};

describe("parseClientMessage control", () => {
  it.each(["pause", "resume"])("accepts %s and drops a stray value", (action) => {
    expect(parseClientMessage({ type: "control", action })).toEqual({
      ok: true,
      message: { type: "control", action },
    });
    expect(parseClientMessage({ type: "control", action, value: 3, extra: 1 })).toEqual({
      ok: true,
      message: { type: "control", action },
    });
  });

  it.each([0.25, 1, 8])("accepts speed %s", (value) => {
    expect(parseClientMessage({ type: "control", action: "speed", value, extra: 1 })).toEqual({
      ok: true,
      message: { type: "control", action: "speed", value },
    });
  });

  it.each([
    ["zero", 0],
    ["negative", -1],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["above the cap", 8.01],
    ["a string", "2"],
    ["null", null],
    ["missing", undefined],
  ])("rejects speed %s", (_name, value) => {
    const result = parseClientMessage({ type: "control", action: "speed", value });
    expect(result).toEqual({ ok: false, error: "control.value must be a speed in (0, 8]" });
  });

  it.each([
    ["missing", undefined],
    ["unknown", "explode"],
    ["a number", 1],
  ])("rejects an action that is %s", (_name, action) => {
    expect(parseClientMessage({ type: "control", action })).toEqual(invalidAction);
  });

  it("rejects an inherited action", () => {
    const message = withInherited({ type: "control" }, { action: "pause" });
    expect(parseClientMessage(message)).toEqual(invalidAction);
  });

  it("ignores an inherited value", () => {
    const message = withInherited({ type: "control", action: "speed" }, { value: 2 });
    expect(parseClientMessage(message).ok).toBe(false);
  });
});
