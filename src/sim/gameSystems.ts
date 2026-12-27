import type { GameData } from "../data/loader";
import type { LevelDef } from "../data/schema";
import { loadRules } from "../data/rules";
import rulesJson from "../data/rules.json";
import { createDefLookup } from "./defs";
import { installFog } from "./fogSystem";
import { footprintTable } from "./footprints";
import { installLifter } from "./lifter";
import { fliersOf, liftTable } from "./liftTable";
import { installMovement } from "./movement";
import { installProduction } from "./production";
import { sightTable } from "./sight";
import { installStorm } from "./stormSystem";
import { stormScheduleOf } from "./stormSchedule";
import type { Sim } from "./tick";
import { defSpeedTable } from "./unitSpeeds";
import { installVibration } from "./vibrationEmitter";
import { installWyrms } from "./wyrm";
import { warningRangeOf, wyrmTable } from "./wyrmParams";

export function installGameSystems(sim: Sim, data: GameData, level: LevelDef): void {
  const defs = createDefLookup(data);
  const footprints = footprintTable(data, defs);
  const speeds = defSpeedTable(data, defs);
  const lifts = liftTable(data);
  installMovement(sim, speeds, footprints, fliersOf(lifts));
  installLifter(sim, lifts, speeds, footprints);
  const rules = loadRules(rulesJson);
  const table = wyrmTable(data);
  installVibration(sim, table, rules.moveVibration);
  installWyrms(sim, table, warningRangeOf(level.wyrms.params));
  installProduction(sim, defs, rules);
  installStorm(
    sim,
    level.storms.map((storm) => stormScheduleOf(storm, sim.world.grid)),
    defs,
  );
  installFog(sim, defs, sightTable(data));
}
