import { describe, expect, it } from "vitest";
import { SELL_KEYS } from "../../src/ui/bindings";
import { CONTROL_GUIDE, keyLabel } from "../../src/ui/controlGuide";

const rows = CONTROL_GUIDE.flatMap((section) => section.rows);
const keysOf = (action: string): string => rows.find((row) => row.action === action)?.keys ?? "";

describe("the guide for structures", () => {
  it("says how to select a structure", () => {
    expect(keysOf("Select a structure")).toMatch(/click.*structure/i);
  });

  it("lists every sell key, and the button", () => {
    const sell = keysOf("Sell the selected structure");
    for (const code of SELL_KEYS) expect(sell).toContain(keyLabel(code));
    expect(sell).toMatch(/Sell button/);
  });

  it("says how to set and clear a rally point", () => {
    expect(keysOf("Set a rally point")).toMatch(/right click ground/i);
    expect(keysOf("Clear the rally point")).toMatch(/Clear rally button/);
  });

  it("keeps sell keys clear of the stop, help and dismiss keys", () => {
    const taken = ["KeyX", "KeyH", "KeyF", "Period", "Escape"];
    for (const code of SELL_KEYS) expect(taken).not.toContain(code);
  });
});
