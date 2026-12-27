import { describe, expect, it } from "vitest";
import { canyonCrowd, type CanyonVariant } from "./helpers/canyonFixture";
import { windowGains } from "./helpers/crowdFixture";

function expectEveryWindowEarns(
  variant: CanyonVariant,
  count: number,
  speed: number,
  windows: number,
): void {
  const sim = canyonCrowd(variant, count, speed);
  windowGains(sim, 1);
  const gains = windowGains(sim, windows);
  expect(gains.filter((gain) => gain <= 0)).toEqual([]);
}

describe("harvesters never freeze each other in a dead-end canyon behind a one-tile corridor", () => {
  it("24 harvesters at speed 250 earn in each of 2 windows after the first", () => {
    expectEveryWindowEarns("fieldout", 24, 250, 2);
  });
});

describe("harvesters never freeze each other with the refinery in a pocket", () => {
  it.each([
    [8, 80],
    [8, 250],
  ])("%i harvesters at speed %i earn in each of 3 windows", (count, speed) => {
    expectEveryWindowEarns("fieldoutpocket", count, speed, 3);
  });
});

describe("harvesters never freeze each other with a pocket at both ends of the corridor", () => {
  it.each([
    [3, 80],
    [3, 250],
    [8, 80],
  ])("%i harvesters at speed %i earn in each of 3 windows", (count, speed) => {
    expectEveryWindowEarns("both", count, speed, 3);
  });
});
