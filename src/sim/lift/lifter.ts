import type { GroundView } from "../fliers";
import { createLiftHandler } from "./liftCommands";
import { createLiftSystem } from "./liftMission";
import type { LiftTable } from "./liftTable";
import type { Sim } from "../tick";

export function installLifter(
  sim: Sim,
  table: LiftTable,
  speeds: Int32Array,
  ground: GroundView,
): void {
  sim.systems.push(createLiftSystem(table, speeds, ground));
  sim.handlers.push(createLiftHandler(table));
}
