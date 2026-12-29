// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FAST_SPEED_KEY, NORMAL_SPEED_KEY, PAUSE_KEY } from "../../src/ui/bindings";
import { mountSpeedControl } from "../../src/ui/speedControl";
import { press } from "./support/pointerFixture";

const ports = { pause: vi.fn(), resume: vi.fn(), setSpeed: vi.fn() };
let dispose: () => void;

beforeEach(() => {
  dispose = mountSpeedControl(document.body, ports);
});

afterEach(() => {
  dispose();
  vi.resetAllMocks();
  document.body.replaceChildren();
});

describe("speed keys and Shift", () => {
  it.each([PAUSE_KEY, NORMAL_SPEED_KEY, FAST_SPEED_KEY])(
    "%s does nothing while Shift is held, so Shift+digit stays free for control groups",
    (code) => {
      press(code, { shiftKey: true });
      expect(ports.pause).not.toHaveBeenCalled();
      expect(ports.resume).not.toHaveBeenCalled();
      expect(ports.setSpeed).not.toHaveBeenCalled();
    },
  );

  it("keeps the current speed when Shift+1 recalls a group while running fast", () => {
    press(FAST_SPEED_KEY);
    ports.setSpeed.mockClear();
    press(NORMAL_SPEED_KEY, { shiftKey: true });
    expect(ports.setSpeed).not.toHaveBeenCalled();
  });

  it("still changes speed and pauses without Shift", () => {
    press(FAST_SPEED_KEY);
    expect(ports.setSpeed).toHaveBeenCalledTimes(1);
    press(PAUSE_KEY);
    expect(ports.pause).toHaveBeenCalledTimes(1);
  });
});
