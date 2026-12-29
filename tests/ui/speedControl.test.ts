// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FAST_SPEED_KEY, NORMAL_SPEED_KEY, PAUSE_KEY } from "../../src/ui/bindings";
import { CONTROL_GUIDE, keyLabel } from "../../src/ui/controlGuide";
import { FAST_SPEED, mountSpeedControl } from "../../src/ui/speedControl";

const ports = { pause: vi.fn(), resume: vi.fn(), setSpeed: vi.fn() };
let root: HTMLElement;
let dispose: () => void;

const buttonFor = (label: string): HTMLButtonElement => {
  const found = [...root.querySelectorAll<HTMLButtonElement>(".ui-speed button")].find(
    (b) => b.textContent === label,
  );
  if (!found) throw new Error(`no ${label} button`);
  return found;
};
const pressed = (): string[] =>
  [...root.querySelectorAll(".ui-speed button")]
    .filter((b) => b.getAttribute("aria-pressed") === "true")
    .map((b) => b.textContent);
const key = (code: string, init: KeyboardEventInit = {}): void => {
  window.dispatchEvent(new KeyboardEvent("keydown", { code, bubbles: true, ...init }));
};

beforeEach(() => {
  root = document.createElement("div");
  document.body.append(root);
  dispose = mountSpeedControl(root, ports);
});

afterEach(() => {
  dispose();
  vi.resetAllMocks();
  document.body.replaceChildren();
});

describe("speed control", () => {
  it("starts at normal speed with its three buttons and sends nothing", () => {
    expect(pressed()).toEqual(["1x"]);
    expect(root.querySelectorAll(".ui-speed button")).toHaveLength(3);
    expect(ports.pause).not.toHaveBeenCalled();
    expect(ports.setSpeed).not.toHaveBeenCalled();
  });

  it("pauses the sim from the Pause button", () => {
    buttonFor("Pause").click();
    expect(ports.pause).toHaveBeenCalledTimes(1);
    expect(pressed()).toEqual(["Pause"]);
  });

  it("runs at double speed from the 2x button, resuming first when paused", () => {
    buttonFor("Pause").click();
    buttonFor("2x").click();
    expect(ports.setSpeed).toHaveBeenLastCalledWith(FAST_SPEED);
    expect(ports.resume).toHaveBeenCalledTimes(1);
    expect(pressed()).toEqual(["2x"]);
  });

  it("sends nothing when the current speed is chosen again", () => {
    buttonFor("2x").click();
    buttonFor("2x").click();
    expect(ports.setSpeed).toHaveBeenCalledTimes(1);
    buttonFor("1x").click();
    buttonFor("1x").click();
    expect(ports.setSpeed).toHaveBeenCalledTimes(2);
  });

  it("returns to normal speed from the 1x button", () => {
    buttonFor("2x").click();
    buttonFor("1x").click();
    expect(ports.setSpeed).toHaveBeenLastCalledWith(1);
    expect(pressed()).toEqual(["1x"]);
  });

  it("toggles pause with its key and resumes at the speed it paused from", () => {
    buttonFor("2x").click();
    ports.setSpeed.mockClear();
    key(PAUSE_KEY);
    expect(ports.pause).toHaveBeenCalledTimes(1);
    expect(pressed()).toEqual(["Pause"]);
    key(PAUSE_KEY);
    expect(ports.resume).toHaveBeenCalledTimes(1);
    expect(ports.setSpeed).toHaveBeenLastCalledWith(FAST_SPEED);
    expect(pressed()).toEqual(["2x"]);
  });

  it("selects the speeds with the number keys", () => {
    key(FAST_SPEED_KEY);
    expect(pressed()).toEqual(["2x"]);
    key(NORMAL_SPEED_KEY);
    expect(pressed()).toEqual(["1x"]);
  });

  it("ignores a held key and keys with modifiers", () => {
    key(PAUSE_KEY, { repeat: true });
    key(PAUSE_KEY, { ctrlKey: true });
    expect(ports.pause).not.toHaveBeenCalled();
  });

  it("stops listening and removes itself on dispose", () => {
    dispose();
    key(PAUSE_KEY);
    expect(ports.pause).not.toHaveBeenCalled();
    expect(root.querySelector(".ui-speed")).toBeNull();
    dispose = mountSpeedControl(root, ports);
  });

  it("is listed in the controls guide with exactly the bound keys", () => {
    const row = CONTROL_GUIDE.flatMap((section) => section.rows).find(
      (r) => r.action === "Pause or resume",
    );
    expect(row?.keys).toBe(keyLabel(PAUSE_KEY));
    const speeds = CONTROL_GUIDE.flatMap((section) => section.rows).find(
      (r) => r.action === "Normal or double speed",
    );
    expect(speeds?.keys).toBe(`${keyLabel(NORMAL_SPEED_KEY)}, ${keyLabel(FAST_SPEED_KEY)}`);
  });
});
