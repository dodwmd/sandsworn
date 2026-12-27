import type { Footprint } from "./footprints";
import { createLiftHandler } from "./liftCommands";
import { createLiftSystem } from "./liftMission";
import type { LiftTable } from "./liftTable";
import type { Sim } from "./tick";

export function installLifter(
  sim: Sim,
  table: LiftTable,
  speeds: Int32Array,
  footprints: readonly Footprint[],
): void {
  sim.systems.push(createLiftSystem(table, speeds, footprints));
  sim.handlers.push(createLiftHandler(table));
}
