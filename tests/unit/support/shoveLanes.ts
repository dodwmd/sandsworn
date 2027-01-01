import type { Sim } from "../../../src/sim/tick";
import { makeSim, order, shippedSpeed, unit } from "./orderFixture";

const MAP = 96;
const MOVERS = 16;
const LANE = 2;
const FRIENDS = 20;
const LANE_LENGTH = 26;

export function buildShoveLanes(): Sim {
  const sim = makeSim(shippedSpeed("infantry"), MAP);
  for (let lane = 0; lane <= MOVERS; lane++) {
    for (let x = 0; x < LANE_LENGTH; x++) {
      order(sim, { type: "holdPosition", unitIds: [unit(sim, x, 1 + lane * LANE)] });
    }
  }
  for (let lane = 0; lane < MOVERS; lane++) {
    const y = 2 + lane * LANE;
    const mover = unit(sim, 0, y);
    for (let i = 0; i < FRIENDS; i++) unit(sim, 1 + i, y);
    order(sim, { type: "move", unitIds: [mover], x: LANE_LENGTH - 1, y });
  }
  return sim;
}
