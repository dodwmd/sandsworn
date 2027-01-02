import { describe, expect, it } from "vitest";
import { PAN_KEYS, ROTATE_KEYS } from "../../src/render/cameraKeys";
import {
  ATTACK_MOVE_KEY,
  DISMISS_KEY,
  HELP_KEYS,
  HOLD_KEY,
  IDLE_HARVESTER_KEY,
  STOP_KEY,
} from "../../src/ui/bindings";
import { CONTROL_GUIDE, keyLabel } from "../../src/ui/controlGuide";

const rows = CONTROL_GUIDE.flatMap((section) => section.rows);

function keysOf(action: string): string {
  return rows.find((row) => row.action === action)?.keys ?? "";
}

describe("the order keys in the guide", () => {
  it("lists hold, attack-move and the idle harvester key with the keys that are bound", () => {
    expect(keysOf("Hold position")).toBe(keyLabel(HOLD_KEY));
    expect(keysOf("Attack-move")).toContain(keyLabel(ATTACK_MOVE_KEY));
    expect(keysOf("Attack-move")).toMatch(/click/i);
    expect(keysOf("Select the next idle harvester")).toBe(keyLabel(IDLE_HARVESTER_KEY));
  });

  it("explains how to queue orders with shift", () => {
    expect(keysOf("Queue orders")).toMatch(/Shift/);
    expect(keysOf("Queue orders")).toMatch(/right click/);
    expect(keysOf("Queue orders")).toMatch(/attack-move/);
  });

  it("labels the idle harvester key as the character on it", () => {
    expect(keyLabel("Period")).toBe(".");
    expect(keysOf("Select the next idle harvester")).toBe(".");
  });

  it("pins the order bindings and the help keys that gave up H", () => {
    expect([STOP_KEY, HOLD_KEY, ATTACK_MOVE_KEY, IDLE_HARVESTER_KEY]).toEqual([
      "KeyX",
      "KeyH",
      "KeyF",
      "Period",
    ]);
    expect([...HELP_KEYS]).toEqual(["?", "F1"]);
  });
});

describe("no key does two jobs", () => {
  it("binds each key code once across camera, orders and dismiss", () => {
    const codes = [
      ...PAN_KEYS.keys(),
      ...ROTATE_KEYS.keys(),
      STOP_KEY,
      HOLD_KEY,
      ATTACK_MOVE_KEY,
      IDLE_HARVESTER_KEY,
      DISMISS_KEY,
    ];
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("keeps the typed help keys off every letter an order uses", () => {
    const letters = [STOP_KEY, HOLD_KEY, ATTACK_MOVE_KEY].map(keyLabel);
    for (const help of HELP_KEYS) expect(letters).not.toContain(help.toUpperCase());
  });
});
