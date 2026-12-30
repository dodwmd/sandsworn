import { describe, expect, it } from "vitest";
import { PAN_KEYS, ROTATE_KEYS } from "../../src/render/cameraKeys";
import * as bindings from "../../src/ui/bindings";
import { CONTROL_GUIDE, keyLabel } from "../../src/ui/controlGuide";

const rows = CONTROL_GUIDE.flatMap((section) => section.rows);
const keysOf = (action: string): string => rows.find((row) => row.action === action)?.keys ?? "";

describe("the guide for training units", () => {
  it("says to select the producer and queue on its panel, and that shift fills the queue", () => {
    const train = keysOf("Train a unit");
    expect(train).toMatch(/select.*(Barracks|producer)/i);
    expect(train).toMatch(/shift/i);
  });

  it("lists the unit list key and how to queue from the keyboard", () => {
    const focus = keysOf("Focus the selected producer's unit list");
    expect(focus).toContain(keyLabel(bindings.UNIT_MENU_KEY));
    expect(focus).toMatch(/Enter/);
  });

  it("says a queued item is cancelled from the producer's queue", () => {
    expect(keysOf("Cancel a queued unit")).toMatch(/x button/i);
  });

  it("keeps the unit list key clear of every other bound key", () => {
    const others = Object.entries(bindings)
      .filter(([name]) => name !== "UNIT_MENU_KEY")
      .flatMap(([, value]) => (Array.isArray(value) ? (value as string[]) : [value as string]));
    const camera = [...PAN_KEYS.keys(), ...ROTATE_KEYS.keys()];
    expect([...others, ...camera]).not.toContain(bindings.UNIT_MENU_KEY);
  });

  it("binds no key to the rally actions, so the unit list key stays free", () => {
    const rally = [keysOf("Set a rally point"), keysOf("Clear the rally point")].join(" ");
    expect(rally).toMatch(/right click/i);
    expect(rally).not.toContain(keyLabel(bindings.UNIT_MENU_KEY));
    expect(Object.keys(bindings).filter((name) => /RALLY/i.test(name))).toEqual([]);
  });
});
