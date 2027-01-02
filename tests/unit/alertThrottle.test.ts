import { describe, expect, it } from "vitest";
import { AlertThrottle } from "../../src/sim/alertThrottle";

const COOLDOWN = 100;
const ID = 3;
const GEN = 0;

describe("AlertThrottle", () => {
  it("takes at tick 0, refuses until the cooldown has fully passed and takes at it", () => {
    const throttle = new AlertThrottle(8, COOLDOWN);
    expect(throttle.take(ID, GEN, 0)).toBe(true);
    expect(throttle.take(ID, GEN, COOLDOWN - 1)).toBe(false);
    expect(throttle.take(ID, GEN, COOLDOWN)).toBe(true);
  });

  it("does not restart the window on a refused take", () => {
    const throttle = new AlertThrottle(8, COOLDOWN);
    throttle.take(ID, GEN, 0);
    throttle.take(ID, GEN, 50);
    expect(throttle.take(ID, GEN, COOLDOWN)).toBe(true);
  });

  it("keeps each id on its own window", () => {
    const throttle = new AlertThrottle(8, COOLDOWN);
    throttle.take(ID, GEN, 0);
    expect(throttle.take(ID + 1, GEN, 1)).toBe(true);
  });

  it("gives a new generation in the same slot its own window", () => {
    const throttle = new AlertThrottle(8, COOLDOWN);
    throttle.take(ID, GEN, 0);
    expect(throttle.take(ID, GEN + 1, 1)).toBe(true);
    expect(throttle.take(ID, GEN + 1, 2)).toBe(false);
  });
});
