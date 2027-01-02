import { describe, expect, it } from "vitest";
import { sharedParkedSamples, type Crowd } from "./support/crowdHarness";

const TICKS = 900;
const SWEPT_SEEDS = [5];
const SEEDS_THAT_STACKED_ON_MAIN = [4];
const SEEDS = [...SWEPT_SEEDS, ...SEEDS_THAT_STACKED_ON_MAIN];

function seedsWithSharedParking(crowd: Crowd): number[] {
  return SEEDS.filter((seed) => sharedParkedSamples(seed, crowd, TICKS) > 0);
}

describe("parked units in a dense crowd", () => {
  it("never share a tile with infantry", () => {
    expect(seedsWithSharedParking("infantry")).toEqual([]);
  });

  it("never share a tile with infantry and scout buggies", () => {
    expect(seedsWithSharedParking("mixed")).toEqual([]);
  });
});
