import { describe, expect, it } from "vitest";
import { crowd, wallsWithGap, windowGains } from "./helpers/crowdFixture";

function expectEveryWindowEarns(
  count: number,
  speed: number,
  windows: number,
  walls = wallsWithGap([], 19),
): void {
  const gains = windowGains(crowd(count, speed, walls), windows);
  expect(gains.filter((gain) => gain <= 0)).toEqual([]);
}

describe("a crowd on a field five tiles from the refinery", () => {
  it.each([
    [16, 80, 5],
    [20, 250, 4],
    [30, 80, 5],
  ])(
    "%i harvesters at speed %i earn in every one of %i windows of 500 ticks",
    (count, speed, windows) => {
      expectEveryWindowEarns(count, speed, windows);
    },
  );
});

describe("a crowd that has to pass a one-tile gap in a wall", () => {
  it.each([
    [8, 80],
    [8, 250],
    [16, 80],
    [16, 250],
  ])("%i harvesters at speed %i earn in every window of 500 ticks", (count, speed) => {
    expectEveryWindowEarns(count, speed, 5, wallsWithGap([14], 19));
  });
});

describe("a crowd that has to pass a two-tile gap in a wall", () => {
  it.each([
    [16, 80],
    [16, 250],
  ])("%i harvesters at speed %i earn in every window of 500 ticks", (count, speed) => {
    expectEveryWindowEarns(count, speed, 5, wallsWithGap([14], 20));
  });
});

describe("a crowd that has to use a one-tile corridor six tiles long", () => {
  it.each([
    [8, 80],
    [16, 250],
  ])("%i harvesters at speed %i earn in every window of 500 ticks", (count, speed) => {
    expectEveryWindowEarns(count, speed, 5, wallsWithGap([12, 14, 16], 19));
  });
});
