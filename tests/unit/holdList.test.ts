import { describe, expect, it } from "vitest";
import { HoldList } from "../../src/sim/holdList";
import { seededRandom } from "./support/mixedSpeed";

const TILES = 3;
const BODIES = 20;
const OPERATIONS = 600;
const FREE = -1;
const SEEDS = [1, 2, 3, 4, 5, 6];
const ADD_SHARE = 0.55;

function removeLast(list: number[], id: number): void {
  const at = list.lastIndexOf(id);
  if (at >= 0) list.splice(at, 1);
}

function expectSame(holds: HoldList, model: number[][]): void {
  model.forEach((expected, tile) => {
    expect(holds.count(tile)).toBe(expected.length);
    expect(holds.last(tile, FREE)).toBe(expected.at(-1) ?? FREE);
    expect(holds.list(tile)).toEqual(expected);
  });
}

describe("HoldList", () => {
  it.each(SEEDS)("matches a plain array through random adds and removes, seed %i", (seed) => {
    const random = seededRandom(seed);
    const holds = new HoldList(TILES);
    const model: number[][] = Array.from({ length: TILES }, () => []);
    for (let step = 0; step < OPERATIONS; step++) {
      const tile = Math.floor(random() * TILES);
      const id = Math.floor(random() * BODIES);
      if (random() < ADD_SHARE) {
        holds.add(tile, id);
        model[tile].push(id);
      } else {
        holds.remove(tile, id);
        removeLast(model[tile], id);
      }
      expectSame(holds, model);
    }
  });
});
